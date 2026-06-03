# AppSpec Generation Pipeline — Design

**Date:** 2026-06-03
**Status:** Approved
**Context:** OneAtlas AI Engineer 3-day trial task.

## Goal

A multi-stage AI generation pipeline that converts a natural-language app description
into a validated, machine-readable **AppSpec**, with a validation layer, a targeted
repair engine, a multi-provider AI gateway with config-driven routing, an integration
registry, SSE streaming, and a minimal frontend.

The hard part is not calling an LLM — it is making output structured, reliable, and
executable across messy inputs and garbage AI responses.

## Decisions (resolved with user)

- **Live provider:** OpenAI (only key available). Gateway supports all 8 as config.
- **Implemented adapters (real code paths):** OpenAI, Anthropic, Groq, Gemini, OpenRouter (5). Only OpenAI has a live key by default; others are config-ready and documented as needing keys.
- **Mock provider:** included — deterministic canned output per stage, and can emit malformed / truncated / garbage output on demand so graders can exercise validation + repair offline with no keys.
- **Vague-prompt policy:** *document assumptions and proceed* (always produce a full AppSpec; never dead-end). Applied consistently across all prompts.
- **Deployment:** Render/Railway as a long-lived Node server (clean SSE; no serverless timeout pain).

## Architecture

Single Next.js (App Router) app, deployed as a Node server. Frontend + API route
handlers in one repo, one deploy. TypeScript **strict**, no `any`. Zod for every
stage schema.

### Module layout (`lib/`)

- `types/` — Zod schemas + inferred TS types for `AppIntent`, `DataSchema`, `AppSpec`, integration registry, jobs.
- `gateway/` — `Provider` interface, adapters (OpenAI, Anthropic, Groq, Gemini, OpenRouter, Mock), routing, cost.
- `pipeline/` — Stage 1 intent, Stage 2 schema, Stage 3 appspec; each is prompt-builder + call + parse + validate + repair.
- `validation/` — structured error objects (never throws); Zod + cross-layer checks.
- `repair/` — 3 classified strategies + repair log.
- `integrations/` — registry, integration definitions, workflow-stub builder.
- `jobs/` — in-memory job store + per-job event bus (for SSE + replay), cost/latency/repair logs.

Plus `eval/` runner and frontend under `app/`.

### AI gateway & routing

- `Provider` interface: `complete({ messages, model, temperature, maxTokens }) → { text, usage }`.
- `routing.config.ts`: each pipeline stage → `{ primary, fallback, escalation }` model IDs plus routing thresholds (cost/latency/flag override). **No model names hardcoded in stages.**
- On `429` / `5xx` from primary → retry via **OpenRouter** equivalent model (universal fallback).
- Repair prompts route to the *same* model that produced the failure; escalate to next tier on repeat failure.
- `COST_TABLE`: per-token input/output rates per model. Cost logged per stage and exposed on job status.
- **Mock provider**: returns realistic JSON per stage; accepts a fault-injection flag (`malformed | truncated | garbage | missing_field | bad_ref`) to deterministically test repair.

### Pipeline stages

1. **Intent Extraction** — input: raw prompt. Output: `AppIntent { appName, appType (enum), features[], entities[], integrations_requested[], assumptions[] }`. Routes to a fast/cheap model. Vague prompt → full output + documented assumptions. Overscoped → reduce to MVP, record cuts in assumptions. Conflicting domain → pick one, document decision.
2. **Schema Generation** — input: AppIntent. Output: `DataSchema` = `EntitySchema[]`. Each entity: `name`, `tableName` (snake_case), `fields[{name,type,nullable,isRelation,isPrimary,isUnique}]`, `relations[{type: hasMany|belongsTo|hasOne, target, foreignKey, onDelete}]`. **Every entity carries `tenantId`.** Relations bidirectionally consistent — inconsistent graphs fail validation and are not passed to Stage 3 (repair attempts to fix first). Routes to a capable model.
3. **App Spec Generation** — input: DataSchema. Output: `AppSpec { pages[], apiEndpoints[], authRules, integrationHooks[], workflowStubs[] }`.
   - `pages`: name, route, layout (list|detail|dashboard|settings), bound entity, components (table|form|chart|card).
   - `apiEndpoints`: path, method, handler desc, bound entity, authRequired, rateLimitFlag.
   - `authRules`: role definitions + permission matrix (read|write|delete) per entity per role.
   - `integrationHooks`: integration IDs from registry.
   - `workflowStubs`: name, trigger {entity,event,condition?}, integration, action, payload (field mappings).
   - Every page has ≥1 corresponding API endpoint. Every workflowStub references a valid entity.

### Validation engine

Runs after every stage, **returns structured errors, never throws**:
- JSON structure matches the stage's Zod schema; required fields present & typed.
- Entity references in relations, pages, workflows resolve to real entities.
- Page↔API consistency (every page has an endpoint).
- Auth rules reference only roles defined in `authRules`.
- Integration hooks reference only registered integrations; actions must be valid for that integration.

### Repair engine (graded core)

When validation fails, attempt a targeted fix before escalating. Three classified strategies:
- **Structural** — malformed/truncated JSON: extract valid portion, fill typed defaults for terminal missing keys.
- **Field** — missing/wrong-typed field: supply default or isolated narrow re-prompt of that field.
- **Consistency** — broken cross-layer ref: resolve deterministically where possible (e.g. drop/repoint a hook, synthesize a missing endpoint for a page, register-or-drop an unknown integration); re-prompt only when non-deterministic.

Every attempt logged: `{ strategy, errorInput, outcome: repaired|escalated|failed }`. Escalation to next model tier only after targeted repair fails. **No blind full retries.**

### Integration layer

Registry entry: `{ id, displayName, authType: oauth2|api_key|webhook_secret|none, triggers[], actions[{ id, description, inputSchema, outputSchema }] }`.

- **Fully implemented** (correct metadata + payload builders; HTTP calls stubbed): **Slack, WhatsApp (Twilio), Gmail, Stripe, Jira, Google Sheets, generic Webhook** — covers every eval prompt.
- **Stubbed** (clear interface + "not yet implemented" note): Salesforce, HubSpot, Notion, Airtable, Twilio SMS, GitHub, Zapier.

Workflow stubs reference registry IDs + valid action IDs. ≥1 stub per integration in `integrations_requested`. Field→payload mappings included so a dev can implement the real call from the stub alone.

### API layer

- `POST /api/generate` → `{ jobId }`.
- `GET /api/generate/:jobId/stream` → SSE: `stage_start`, `stage_complete`, `stage_failed`, `generation_complete`; each event has stage name, timestamp, partial output or error+repair log. Stays open until job resolves. **On reconnect, replays all prior events.**
- `GET /api/generate/:jobId` → job status, full AppSpec (or error), repair log, cost breakdown (tokens/stage, est USD/provider), latency/stage.
- `GET /api/integrations` → full registry.
- `POST /api/generate/:jobId/repair` → `{ stage, errorHint }` to manually trigger a repair pass.

### Frontend (minimal, Tailwind, no animations/marketing)

Prompt input + submit; live stage progress (name / running|complete|failed / latency) from SSE; AppSpec panel (entities+fields as readable list, pages+APIs as table, hooks+stubs by name); error panel (validation error + repair strategy attempted + outcome); integration panel listing the registry. No raw JSON dump.

### Evaluation suite

`eval/` script runs all 12 prompts (7 standard + 5 edge), records per prompt: success Y/N, failed stage, repair strategy, retry count, latency ms, est token cost, integrations detected. Writes `evaluation-log.json` + a ≤300-word summary (success rate, most common failure, weakest stage, one concrete next fix) with real numbers.

## Scope cuts (documented)

- Only OpenAI live; other adapters real but key-gated.
- Job store is in-memory (single instance) — acceptable for trial; documented. SSE replay works within process lifetime.
- 7 integrations fully implemented, 7 stubbed.
- No live OAuth / real third-party HTTP — payload shape + metadata correct, calls stubbed.

## Non-goals

Real code generation from AppSpec, persistent DB, auth on the platform itself, multi-instance scaling.
