# OneAtlas AppSpec Pipeline

A multi-stage AI pipeline that turns a natural-language product prompt into a structured application specification. A prompt flows through three stages — **AppIntent → DataSchema → AppSpec** — each validated by a structured validation engine and healed by a repair engine when output is malformed. Model calls go through a config-driven multi-provider gateway, integrations are described by a typed integration registry, progress streams to the browser over Server-Sent Events, and a minimal Next.js frontend drives the whole thing.

## Quickstart (under 5 minutes)

```bash
npm install                 # plain install works for most setups
# Behind a corporate proxy with SSL cert issues? Fall back to:
# npm install --strict-ssl=false

cp .env.example .env
# Then EITHER set a real key in .env to run live on Google Gemini (the
# configured live default):
#   GEMINI_API_KEY=...
# OR leave all keys empty / set USE_MOCK_PROVIDER=true to run fully offline.

npm run dev                 # http://localhost:3000
```

Open http://localhost:3000, type a prompt (e.g. "Build a CRM for a real estate agency …"), and watch each stage stream in.

### Live provider: Google Gemini

The configured live default is **Google Gemini** (set `GEMINI_API_KEY`). Per-stage models are routed in `lib/gateway/routing.config.ts`:

| Stage | Model |
| --- | --- |
| Intent | `gemini-2.5-flash-lite` |
| Schema | `gemini-2.5-flash` |
| AppSpec | `gemini-2.5-flash` |

> `gemini-2.5-pro` requires a paid tier — the free tier blocks it (limit 0). To use it, edit the `schema`/`appspec` primary in `lib/gateway/routing.config.ts`.

The gateway itself is provider-agnostic: adapters for **OpenAI, Anthropic, Groq, and OpenRouter** are also implemented and key-gated. Set any of their keys to route to them instead.

### Local TLS / corporate proxy

If your machine sits behind a TLS-intercepting proxy, Node's built-in `fetch` can fail with `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`. Point Node at your system CA bundle (the repo ships a gitignored `.local-ca.pem` exported from the macOS keychain):

```bash
export NODE_EXTRA_CA_CERTS="$PWD/.local-ca.pem"
```

This is **environment-specific** — a clean network or a deployed instance does not need it.

## Run with zero API keys

You do not need any provider key to run the project. If no provider key is set (or `USE_MOCK_PROVIDER=true`), the entire pipeline runs on a **deterministic mock provider** offline:

- Every stage returns a fixture-derived, schema-valid response — no network calls.
- The mock supports **fault injection**, so you can deliberately produce malformed output and exercise the repair engine (structural / field / consistency strategies + escalation) without spending tokens.
- Costs are reported as `$0` (the mock's cost rate is zero) while token counts remain realistic.

This is the same mode `npm run eval` uses by default.

## Environment variables

| Variable | What it does |
| --- | --- |
| `GEMINI_API_KEY` | **Primary live key.** Routes all stages to Google Gemini (the configured live default). |
| `OPENAI_API_KEY` | Key for the OpenAI adapter (optional/configurable route). |
| `ANTHROPIC_API_KEY` | Key for the Anthropic adapter (optional/configurable route). |
| `GROQ_API_KEY` | Key for the Groq adapter (optional/configurable route). |
| `OPENROUTER_API_KEY` | Key for the OpenRouter adapter, used for 429/5xx failover to an equivalent model. |
| `MISTRAL_API_KEY` / `DEEPSEEK_API_KEY` / `GOOGLE_AI_API_KEY` | Recognized provider keys; presence of any flips the pipeline out of mock mode. |
| `USE_MOCK_PROVIDER` | Set to `"true"` to force the offline deterministic mock provider regardless of keys. If no provider key is set, the mock is used automatically. |
| `PORT` | Port for `npm run dev` / `npm run start` (default `3000`). |
| `NODE_EXTRA_CA_CERTS` | Optional, local-only: path to a CA bundle (e.g. `.local-ca.pem`) for machines behind a TLS-intercepting proxy. Not needed when deployed. |

## Architecture

**Three pipeline stages** (`lib/pipeline/`):

1. **Intent** (`stage1-intent.ts`) — parses the raw prompt into an `AppIntent` (app type, entities, features, requested integrations, and explicit assumptions for under-specified prompts).
2. **Schema** (`stage2-schema.ts`) — derives a normalized `DataSchema` (entities, fields, relations) from the intent.
3. **AppSpec** (`stage3-appspec.ts`) — produces the final `AppSpec`: pages, API endpoints, auth rules, integration hooks, and workflow stubs.

**Gateway** (`lib/gateway/`) — config-driven, provider-agnostic model routing in `routing.config.ts` (per-stage `primary` / `fallback` / `escalation` model refs). The configured live default is Google Gemini; nothing is hardcoded in stage code. Pricing comes from `cost.ts`'s `COST_TABLE`. On a `429` or `5xx` from the primary, the gateway fails over to the OpenRouter-equivalent model. Adapters live in `lib/gateway/providers/`.

**Validation engine** (`lib/validation/`) — Zod-backed validators that return **structured error objects and never throw**, so the repair engine can act on precise field-level diagnostics.

**Repair engine** (`lib/repair/`) — three strategies applied in order — **structural** (fix shape/JSON), **field** (fix individual invalid fields), **consistency** (fix cross-field/cross-entity contradictions) — with **escalation** to a stronger model when local repair fails. **Every attempt is logged** to the job's `repairLog`.

**Integration registry** (`lib/integrations/`) — typed metadata, triggers, actions, and payload builders for each supported integration.

**SSE API** — the pipeline emits `stage_start` / `stage_complete` / `stage_failed` / `generation_complete` events that stream to the client.

## API endpoints

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/generate` | Start a generation job from a prompt; returns a job id. |
| `GET` | `/api/generate/:id` | Fetch current job state (stages, partials, costs, repair log). |
| `GET` | `/api/generate/:id/stream` | SSE stream of job events as the pipeline runs. |
| `POST` | `/api/generate/:id/repair` | Trigger a manual repair pass on a job. |
| `GET` | `/api/integrations` | List the integration registry (metadata, triggers, actions). |

## Integrations

**Fully implemented** (registry metadata + payload builders correct; actual outbound HTTP is stubbed):

`slack`, `whatsapp`, `gmail`, `stripe`, `jira`, `google_sheets`, `webhook`

**Stubbed (interface-only)** — present in the registry so the pipeline can reference them, but without payload builders:

`salesforce`, `hubspot`, `notion`, `airtable`, `twilio_sms`, `github`, `zapier`

> No live OAuth or third-party HTTP is performed by either group. For the fully-implemented set, the **payload shapes and metadata are correct**, so a developer can drop in the real HTTP/OAuth call without changing the surrounding contract.

## Scope cuts (documented)

- **Provider-agnostic gateway, one configured live default:** the configured live default is Google Gemini. The OpenAI, Anthropic, Groq, and OpenRouter adapters are implemented but key-gated (used only when their keys are present / as fallback routes).
- **In-memory job store:** jobs live in a single-instance in-memory store (`lib/jobs/store.ts`); state is not shared across processes and does not persist across restarts.
- **Integrations:** 7 fully modeled, 7 stubbed (see above).
- **No real third-party HTTP:** integration calls and provider failover paths are modeled, not executed against live services.

## How to test

| Command | What it does |
| --- | --- |
| `npm run test` | Vitest suite (117 tests) covering gateway, validation, repair, pipeline, integrations. |
| `npm run typecheck` | `tsc --noEmit` in strict mode (no `any`, `noUncheckedIndexedAccess`). |
| `npm run eval` | Runs all 12 evaluation prompts and writes `evaluation-log.json` + `EVALUATION_SUMMARY.md`. |
| `npm run build` | Production Next.js build. |

## Provider note

The gateway supports all 8 providers from the brief as configurable routing options. The configured live default is **Google Gemini** (Gemini 2.5 family). Concrete adapters are also implemented for **OpenAI, Anthropic, Groq, and OpenRouter**; the deterministic mock provider stands in for offline runs.
