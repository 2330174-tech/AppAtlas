# AppSpec Generation Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a multi-stage AI pipeline that turns a natural-language app description into a validated, machine-readable AppSpec, with validation, a targeted repair engine, a config-driven multi-provider gateway, an integration registry, SSE streaming, a minimal frontend, and a 12-prompt evaluation suite.

**Architecture:** Single Next.js (App Router) app deployed as a Node server. `lib/` holds the engine (types, gateway, pipeline, validation, repair, integrations, jobs). API route handlers expose generate/stream/status/repair/integrations. The pipeline runs async after `POST /api/generate`; an in-memory job store + per-job event bus drive SSE with replay. A mock provider makes everything runnable offline and lets graders inject malformed AI output.

**Tech Stack:** TypeScript (strict, no `any`), Next.js 15 App Router, React, TailwindCSS, Zod, Vitest, OpenAI SDK (+ adapters for Anthropic/Groq/Gemini/OpenRouter via fetch), `eventsource-parser` not needed (we emit, not consume server-side).

---

## File Structure

```
package.json, tsconfig.json (strict), vitest.config.ts, tailwind, next.config
.env.example
lib/
  types/
    intent.ts        # AppIntent Zod + type, appType enum
    schema.ts        # DataSchema / EntitySchema Zod + type
    appspec.ts       # AppSpec Zod + type
    integrations.ts  # registry types (IntegrationDef, Trigger, Action)
    jobs.ts          # Job, StageRecord, RepairLogEntry, CostRecord, JobEvent
    index.ts
  gateway/
    types.ts         # Provider interface, CompletionRequest/Result, Usage
    cost.ts          # COST_TABLE + cost calc
    routing.config.ts# stage -> {primary, fallback, escalation} + thresholds
    providers/
      openai.ts
      anthropic.ts
      groq.ts
      gemini.ts
      openrouter.ts
      mock.ts        # deterministic + fault injection
    gateway.ts       # selects provider, retry/fallback/escalation, logs cost
  validation/
    errors.ts        # ValidationError type + ValidationResult
    intent.ts schema.ts appspec.ts   # per-stage validators (cross-layer too)
    index.ts
  repair/
    log.ts           # RepairLogger
    structural.ts field.ts consistency.ts
    repair.ts        # orchestrates: classify -> strategy -> escalate
  pipeline/
    prompts.ts       # prompt builders per stage
    stage1-intent.ts stage2-schema.ts stage3-appspec.ts
    pipeline.ts      # runs all stages, emits events, fills cost/latency
  integrations/
    registry.ts      # the registry (7 full + 7 stubbed)
    workflow-stubs.ts# build workflowStubs from intent + schema + registry
  jobs/
    store.ts         # in-memory Map<jobId, Job> + event bus + replay
app/
  api/generate/route.ts
  api/generate/[jobId]/route.ts
  api/generate/[jobId]/stream/route.ts
  api/generate/[jobId]/repair/route.ts
  api/integrations/route.ts
  page.tsx + components/ (PromptInput, StageProgress, AppSpecPanel, ErrorPanel, IntegrationPanel)
  layout.tsx, globals.css
eval/
  prompts.ts run.ts   # writes evaluation-log.json + summary
README.md
```

---

## Phase 0 — Scaffold

### Task 0: Project scaffold + strict TS + test runner

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `next.config.ts`, `tailwind.config.ts`, `postcss.config.mjs`, `app/globals.css`, `app/layout.tsx`, `app/page.tsx` (placeholder), `.env.example`, `.gitignore`

- [ ] **Step 1: Create package.json**

```json
{
  "name": "oneatlas-appspec-pipeline",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start -p ${PORT:-3000}",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "eval": "tsx eval/run.ts"
  },
  "dependencies": {
    "next": "^15.1.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "zod": "^3.23.8",
    "openai": "^4.67.0"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "autoprefixer": "^10.4.20",
    "postcss": "^8.4.47",
    "tailwindcss": "^3.4.14",
    "tsx": "^4.19.0",
    "typescript": "^5.6.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2: tsconfig.json — strict, no any, path alias `@/`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitAny": true,
    "noImplicitOverride": true,
    "exactOptionalPropertyTypes": false,
    "jsx": "preserve",
    "incremental": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 3: vitest.config.ts**

```ts
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: { environment: "node", include: ["**/*.test.ts"] },
});
```

- [ ] **Step 4: next.config.ts, tailwind.config.ts, postcss.config.mjs, globals.css**

`next.config.ts`:
```ts
import type { NextConfig } from "next";
const config: NextConfig = { reactStrictMode: true };
export default config;
```
`tailwind.config.ts`:
```ts
import type { Config } from "tailwindcss";
export default { content: ["./app/**/*.{ts,tsx}"], theme: { extend: {} }, plugins: [] } satisfies Config;
```
`postcss.config.mjs`:
```js
export default { plugins: { tailwindcss: {}, autoprefixer: {} } };
```
`app/globals.css`:
```css
@tailwind base;
@tailwind components;
@tailwind utilities;
```

- [ ] **Step 5: layout.tsx + placeholder page.tsx**

`app/layout.tsx`:
```tsx
import "./globals.css";
export const metadata = { title: "OneAtlas AppSpec Pipeline" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body className="bg-zinc-950 text-zinc-100">{children}</body></html>);
}
```
`app/page.tsx`:
```tsx
export default function Home() { return <main className="p-6">Pipeline UI loads here.</main>; }
```

- [ ] **Step 6: .env.example + .gitignore**

`.env.example`:
```
# At least one real provider key, or run fully on the mock provider.
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
GROQ_API_KEY=
GEMINI_API_KEY=
OPENROUTER_API_KEY=
# Force mock provider for offline/deterministic runs:
USE_MOCK_PROVIDER=false
PORT=3000
```
`.gitignore`:
```
node_modules
.next
.env
.env.local
*.log
coverage
```

- [ ] **Step 7: Install + verify typecheck**

Run: `npm install && npm run typecheck`
Expected: installs; typecheck passes (0 errors).

- [ ] **Step 8: Commit**

```bash
git add -A && git commit -m "chore: scaffold Next.js + strict TS + vitest"
```

---

## Phase 1 — Types (Zod schemas are the contract)

### Task 1: AppIntent schema

**Files:** Create `lib/types/intent.ts`, Test `lib/types/intent.test.ts`

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { AppIntentSchema, APP_TYPES } from "@/lib/types/intent";

describe("AppIntentSchema", () => {
  it("accepts a valid intent", () => {
    const r = AppIntentSchema.safeParse({
      appName: "RealtyCRM", appType: "crm",
      features: ["lead management"], entities: ["Lead", "Property"],
      integrations_requested: ["whatsapp"], assumptions: [],
      clarification_required: false,
    });
    expect(r.success).toBe(true);
  });
  it("rejects an unknown appType", () => {
    const r = AppIntentSchema.safeParse({
      appName: "X", appType: "spaceship", features: [], entities: [],
      integrations_requested: [], assumptions: [],
    });
    expect(r.success).toBe(false);
  });
  it("exposes the 8 app types", () => {
    expect(APP_TYPES).toContain("custom");
    expect(APP_TYPES.length).toBe(8);
  });
});
```

- [ ] **Step 2: Run — expect FAIL** (`npx vitest run lib/types/intent.test.ts`)

- [ ] **Step 3: Implement**

```ts
import { z } from "zod";

export const APP_TYPES = [
  "crm", "project_management", "ecommerce", "hr_tool",
  "inventory", "content_platform", "analytics", "custom",
] as const;

export const AppIntentSchema = z.object({
  appName: z.string().min(1),
  appType: z.enum(APP_TYPES),
  features: z.array(z.string()),
  entities: z.array(z.string()),
  integrations_requested: z.array(z.string()),
  assumptions: z.array(z.string()),
  clarification_required: z.boolean().default(false),
  clarification_question: z.string().optional(),
});

export type AppIntent = z.infer<typeof AppIntentSchema>;
export type AppType = (typeof APP_TYPES)[number];
```

- [ ] **Step 4: Run — expect PASS**
- [ ] **Step 5: Commit** (`git add -A && git commit -m "feat: AppIntent schema"`)

### Task 2: DataSchema / EntitySchema

**Files:** Create `lib/types/schema.ts`, Test `lib/types/schema.test.ts`

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { DataSchemaSchema, EntitySchemaSchema } from "@/lib/types/schema";

const lead = {
  name: "Lead", tableName: "lead",
  fields: [
    { name: "id", type: "uuid", nullable: false, isRelation: false, isPrimary: true, isUnique: true },
    { name: "tenantId", type: "uuid", nullable: false, isRelation: false, isPrimary: false, isUnique: false },
  ],
  relations: [{ type: "belongsTo", target: "Agent", foreignKey: "agentId", onDelete: "cascade" }],
};

describe("schema", () => {
  it("accepts a valid entity", () => {
    expect(EntitySchemaSchema.safeParse(lead).success).toBe(true);
  });
  it("rejects bad relation type", () => {
    expect(EntitySchemaSchema.safeParse({ ...lead, relations: [{ type: "wat", target: "X", foreignKey: "y", onDelete: "cascade" }] }).success).toBe(false);
  });
  it("DataSchema is an array of entities", () => {
    expect(DataSchemaSchema.safeParse([lead]).success).toBe(true);
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement**

```ts
import { z } from "zod";

export const FieldSchema = z.object({
  name: z.string().min(1),
  type: z.string().min(1),
  nullable: z.boolean(),
  isRelation: z.boolean(),
  isPrimary: z.boolean(),
  isUnique: z.boolean(),
});

export const RELATION_TYPES = ["hasMany", "belongsTo", "hasOne"] as const;
export const ON_DELETE = ["cascade", "set_null", "restrict", "no_action"] as const;

export const RelationSchema = z.object({
  type: z.enum(RELATION_TYPES),
  target: z.string().min(1),
  foreignKey: z.string().min(1),
  onDelete: z.enum(ON_DELETE),
});

export const EntitySchemaSchema = z.object({
  name: z.string().min(1),
  tableName: z.string().regex(/^[a-z][a-z0-9_]*$/, "snake_case required"),
  fields: z.array(FieldSchema).min(1),
  relations: z.array(RelationSchema),
});

export const DataSchemaSchema = z.array(EntitySchemaSchema);

export type Field = z.infer<typeof FieldSchema>;
export type Relation = z.infer<typeof RelationSchema>;
export type EntitySchema = z.infer<typeof EntitySchemaSchema>;
export type DataSchema = z.infer<typeof DataSchemaSchema>;
```

- [ ] **Step 4: Run — expect PASS**
- [ ] **Step 5: Commit**

### Task 3: AppSpec schema

**Files:** Create `lib/types/appspec.ts`, Test `lib/types/appspec.test.ts`

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { AppSpecSchema } from "@/lib/types/appspec";

const spec = {
  pages: [{ name: "Leads", route: "/leads", layout: "list", entity: "Lead", components: ["table"] }],
  apiEndpoints: [{ path: "/api/leads", method: "GET", handler: "list leads", entity: "Lead", authRequired: true, rateLimit: false }],
  authRules: { roles: ["admin", "agent"], permissions: { Lead: { admin: ["read","write","delete"], agent: ["read"] } } },
  integrationHooks: ["whatsapp"],
  workflowStubs: [{
    name: "Notify on deal closed", integration: "whatsapp", action: "send_template_message",
    trigger: { entity: "Deal", event: "status_changed", condition: "status === 'closed'" },
    payload: { to: "Deal.contactPhone", template: "deal_closed" },
  }],
};

describe("AppSpecSchema", () => {
  it("accepts a valid spec", () => { expect(AppSpecSchema.safeParse(spec).success).toBe(true); });
  it("rejects an invalid layout", () => {
    const bad = structuredClone(spec); bad.pages[0].layout = "carousel";
    expect(AppSpecSchema.safeParse(bad).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement**

```ts
import { z } from "zod";

export const LAYOUTS = ["list", "detail", "dashboard", "settings"] as const;
export const COMPONENTS = ["table", "form", "chart", "card"] as const;
export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export const TRIGGER_EVENTS = ["created", "updated", "deleted", "status_changed"] as const;
export const PERMISSIONS = ["read", "write", "delete"] as const;

export const PageSchema = z.object({
  name: z.string().min(1),
  route: z.string().min(1),
  layout: z.enum(LAYOUTS),
  entity: z.string().min(1),
  components: z.array(z.enum(COMPONENTS)).min(1),
});

export const ApiEndpointSchema = z.object({
  path: z.string().min(1),
  method: z.enum(HTTP_METHODS),
  handler: z.string().min(1),
  entity: z.string().min(1),
  authRequired: z.boolean(),
  rateLimit: z.boolean(),
});

export const AuthRulesSchema = z.object({
  roles: z.array(z.string().min(1)).min(1),
  // entity -> role -> permissions[]
  permissions: z.record(z.string(), z.record(z.string(), z.array(z.enum(PERMISSIONS)))),
});

export const WorkflowStubSchema = z.object({
  name: z.string().min(1),
  integration: z.string().min(1),
  action: z.string().min(1),
  trigger: z.object({
    entity: z.string().min(1),
    event: z.enum(TRIGGER_EVENTS),
    condition: z.string().optional(),
  }),
  payload: z.record(z.string(), z.string()),
});

export const AppSpecSchema = z.object({
  pages: z.array(PageSchema),
  apiEndpoints: z.array(ApiEndpointSchema),
  authRules: AuthRulesSchema,
  integrationHooks: z.array(z.string()),
  workflowStubs: z.array(WorkflowStubSchema),
});

export type Page = z.infer<typeof PageSchema>;
export type ApiEndpoint = z.infer<typeof ApiEndpointSchema>;
export type AuthRules = z.infer<typeof AuthRulesSchema>;
export type WorkflowStub = z.infer<typeof WorkflowStubSchema>;
export type AppSpec = z.infer<typeof AppSpecSchema>;
```

- [ ] **Step 4: Run — expect PASS**
- [ ] **Step 5: Commit**

### Task 4: Integration registry types + Job types + barrel

**Files:** Create `lib/types/integrations.ts`, `lib/types/jobs.ts`, `lib/types/index.ts`; Test `lib/types/integrations.test.ts`

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { IntegrationDefSchema } from "@/lib/types/integrations";

describe("IntegrationDefSchema", () => {
  it("validates an integration def", () => {
    const r = IntegrationDefSchema.safeParse({
      id: "slack", displayName: "Slack", authType: "oauth2", implemented: true,
      triggers: [{ event: "status_changed", description: "record status changed" }],
      actions: [{ id: "send_message", description: "send to channel",
        inputSchema: { channel: "string", text: "string" }, outputSchema: { ts: "string" } }],
    });
    expect(r.success).toBe(true);
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement `lib/types/integrations.ts`**

```ts
import { z } from "zod";
import { TRIGGER_EVENTS } from "./appspec";

export const AUTH_TYPES = ["oauth2", "api_key", "webhook_secret", "none"] as const;

export const IntegrationTriggerSchema = z.object({
  event: z.enum(TRIGGER_EVENTS),
  description: z.string(),
});

export const IntegrationActionSchema = z.object({
  id: z.string().min(1),
  description: z.string(),
  inputSchema: z.record(z.string(), z.string()),
  outputSchema: z.record(z.string(), z.string()),
});

export const IntegrationDefSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1),
  authType: z.enum(AUTH_TYPES),
  implemented: z.boolean(),
  triggers: z.array(IntegrationTriggerSchema),
  actions: z.array(IntegrationActionSchema),
});

export type IntegrationAction = z.infer<typeof IntegrationActionSchema>;
export type IntegrationDef = z.infer<typeof IntegrationDefSchema>;
```

- [ ] **Step 4: Implement `lib/types/jobs.ts`**

```ts
import type { AppIntent } from "./intent";
import type { DataSchema } from "./schema";
import type { AppSpec } from "./appspec";

export type StageName = "intent" | "schema" | "appspec";
export type StageStatus = "pending" | "running" | "complete" | "failed";

export interface RepairLogEntry {
  stage: StageName;
  strategy: "structural" | "field" | "consistency" | "escalation";
  errorInput: string;
  outcome: "repaired" | "escalated" | "failed";
  detail?: string;
  at: string;
}

export interface CostRecord {
  stage: StageName;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  usd: number;
}

export interface StageRecord {
  name: StageName;
  status: StageStatus;
  latencyMs?: number;
  startedAt?: string;
  finishedAt?: string;
  retryCount: number;
}

export type JobEventType =
  | "stage_start" | "stage_complete" | "stage_failed" | "generation_complete";

export interface JobEvent {
  type: JobEventType;
  stage?: StageName;
  timestamp: string;
  partial?: unknown;
  error?: string;
  repairLog?: RepairLogEntry[];
  seq: number;
}

export interface Job {
  id: string;
  prompt: string;
  status: "running" | "complete" | "failed";
  createdAt: string;
  stages: StageRecord[];
  intent?: AppIntent;
  schema?: DataSchema;
  appSpec?: AppSpec;
  repairLog: RepairLogEntry[];
  costs: CostRecord[];
  error?: string;
  events: JobEvent[];
}
```

- [ ] **Step 5: Implement `lib/types/index.ts`** (barrel re-export of all type modules)

```ts
export * from "./intent";
export * from "./schema";
export * from "./appspec";
export * from "./integrations";
export * from "./jobs";
```

- [ ] **Step 6: Run — expect PASS; then `npm run typecheck`**
- [ ] **Step 7: Commit**

---

## Phase 2 — AI Gateway

### Task 5: Provider interface + COST_TABLE + routing config

**Files:** Create `lib/gateway/types.ts`, `lib/gateway/cost.ts`, `lib/gateway/routing.config.ts`; Test `lib/gateway/cost.test.ts`

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { estimateCost, COST_TABLE } from "@/lib/gateway/cost";

describe("cost", () => {
  it("computes USD from tokens for a known model", () => {
    const usd = estimateCost("gpt-4o-mini", 1000, 1000);
    expect(usd).toBeGreaterThan(0);
  });
  it("returns 0 for the mock model", () => {
    expect(estimateCost("mock", 1000, 1000)).toBe(0);
  });
  it("every routed model has a cost entry", () => {
    expect(COST_TABLE["gpt-4o"]).toBeDefined();
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement `lib/gateway/types.ts`**

```ts
export interface Usage { promptTokens: number; completionTokens: number; }
export interface CompletionRequest {
  system: string;
  user: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  /** mock-only fault injection */
  fault?: "none" | "malformed" | "truncated" | "garbage" | "missing_field" | "bad_ref";
  stage?: "intent" | "schema" | "appspec";
}
export interface CompletionResult { text: string; usage: Usage; model: string; provider: string; }
export interface Provider {
  readonly name: string;
  /** which model ids this provider can serve */
  supports(model: string): boolean;
  complete(req: CompletionRequest): Promise<CompletionResult>;
}
export class ProviderHttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
```

- [ ] **Step 4: Implement `lib/gateway/cost.ts`**

```ts
// USD per 1K tokens {input, output}. Approximate published rates.
export const COST_TABLE: Record<string, { in: number; out: number }> = {
  "gpt-4o": { in: 0.0025, out: 0.01 },
  "gpt-4o-mini": { in: 0.00015, out: 0.0006 },
  "claude-sonnet-4-6": { in: 0.003, out: 0.015 },
  "claude-haiku-4-5": { in: 0.0008, out: 0.004 },
  "llama-3.3-70b-versatile": { in: 0.00059, out: 0.00079 },
  "gemini-1.5-flash": { in: 0.000075, out: 0.0003 },
  "gemini-1.5-pro": { in: 0.00125, out: 0.005 },
  "openrouter/auto": { in: 0.001, out: 0.002 },
  mock: { in: 0, out: 0 },
};

export function estimateCost(model: string, promptTokens: number, completionTokens: number): number {
  const rate = COST_TABLE[model] ?? { in: 0, out: 0 };
  return (promptTokens / 1000) * rate.in + (completionTokens / 1000) * rate.out;
}
```

- [ ] **Step 5: Implement `lib/gateway/routing.config.ts`**

```ts
import type { StageName } from "@/lib/types/jobs";

export interface ModelRef { provider: string; model: string; }
export interface StageRoute {
  primary: ModelRef;
  fallback: ModelRef;      // tried when primary fails after retry
  escalation: ModelRef;    // higher tier when repair re-fails
  maxRepairAttempts: number;
}

// Config-driven. NO model names appear in stage code — only here.
// OpenRouter is the universal 429/5xx fallback (see gateway.ts).
export const ROUTING: Record<StageName, StageRoute> = {
  intent: {
    primary: { provider: "openai", model: "gpt-4o-mini" },
    fallback: { provider: "groq", model: "llama-3.3-70b-versatile" },
    escalation: { provider: "openai", model: "gpt-4o" },
    maxRepairAttempts: 2,
  },
  schema: {
    primary: { provider: "openai", model: "gpt-4o" },
    fallback: { provider: "gemini", model: "gemini-1.5-pro" },
    escalation: { provider: "anthropic", model: "claude-sonnet-4-6" },
    maxRepairAttempts: 2,
  },
  appspec: {
    primary: { provider: "openai", model: "gpt-4o" },
    fallback: { provider: "anthropic", model: "claude-sonnet-4-6" },
    escalation: { provider: "gemini", model: "gemini-1.5-pro" },
    maxRepairAttempts: 2,
  },
};

export const OPENROUTER_EQUIVALENT: Record<string, string> = {
  "gpt-4o": "openai/gpt-4o",
  "gpt-4o-mini": "openai/gpt-4o-mini",
  "claude-sonnet-4-6": "anthropic/claude-3.5-sonnet",
  "gemini-1.5-pro": "google/gemini-pro-1.5",
  "llama-3.3-70b-versatile": "meta-llama/llama-3.3-70b-instruct",
};

export function useMock(): boolean {
  return process.env.USE_MOCK_PROVIDER === "true" || !process.env.OPENAI_API_KEY;
}
```

- [ ] **Step 6: Run — expect PASS; typecheck**
- [ ] **Step 7: Commit**

### Task 6: Mock provider (deterministic + fault injection)

**Files:** Create `lib/gateway/providers/mock.ts`, `lib/gateway/mock-fixtures.ts`; Test `lib/gateway/providers/mock.test.ts`

The mock returns valid stage JSON derived from the prompt, OR a deliberately broken
response when `fault` is set. This is what lets graders test repair offline.

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { MockProvider } from "@/lib/gateway/providers/mock";

const p = new MockProvider();

describe("MockProvider", () => {
  it("returns parseable intent JSON by default", async () => {
    const r = await p.complete({ system: "", user: "Build a CRM with whatsapp", model: "mock", stage: "intent" });
    const obj = JSON.parse(r.text);
    expect(obj.appType).toBeDefined();
    expect(Array.isArray(obj.entities)).toBe(true);
  });
  it("emits malformed JSON when fault=malformed", async () => {
    const r = await p.complete({ system: "", user: "x", model: "mock", stage: "intent", fault: "malformed" });
    expect(() => JSON.parse(r.text)).toThrow();
  });
  it("emits truncated JSON when fault=truncated", async () => {
    const r = await p.complete({ system: "", user: "x", model: "mock", stage: "schema", fault: "truncated" });
    expect(r.text.trim().endsWith("}")).toBe(false);
  });
  it("reports token usage", async () => {
    const r = await p.complete({ system: "sys", user: "hello", model: "mock", stage: "intent" });
    expect(r.usage.promptTokens).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement `lib/gateway/mock-fixtures.ts`**

Build deterministic fixtures from the user prompt. Detect appType + integrations + a small entity set by keyword. Provide three builders: `mockIntent(prompt)`, `mockSchema(intent)`, `mockAppSpec(schema, intent)` returning plain objects that satisfy the Zod schemas. Keyword maps:

```ts
import type { AppIntent } from "@/lib/types/intent";

const INTEGRATION_KEYWORDS: Record<string, string> = {
  whatsapp: "whatsapp", slack: "slack", email: "gmail", gmail: "gmail",
  stripe: "stripe", jira: "jira", "google sheet": "google_sheets", sheets: "google_sheets",
};
const TYPE_KEYWORDS: Array<[RegExp, AppIntent["appType"]]> = [
  [/crm|lead|deal/i, "crm"], [/task|project|milestone/i, "project_management"],
  [/inventory|stock|warehouse|supplier/i, "inventory"], [/hr|employee|leave|payroll/i, "hr_tool"],
  [/shop|ecommerce|order|product|payment/i, "ecommerce"],
  [/event|content|blog|article/i, "content_platform"], [/analytics|dashboard|report/i, "analytics"],
];
// mockIntent: pick first matching type (else custom), extract integrations,
// derive 2-4 capitalized noun entities, push an assumption if prompt < 10 words.
// mockSchema: for each entity emit id(uuid,pk), tenantId(uuid), name(string),
//   createdAt(timestamp) fields + one belongsTo relation chain that is
//   bidirectionally consistent (add reciprocal hasMany on the target).
// mockAppSpec: per entity -> list page + detail page + matching CRUD endpoints,
//   authRules {roles:["admin","user"], permissions per entity},
//   integrationHooks = intent.integrations_requested (mapped to registry ids),
//   workflowStubs: one per requested integration using registry's first action.
```
(Implement the three builder functions fully here; they are the deterministic source of truth used by tests and offline runs.)

- [ ] **Step 4: Implement `lib/gateway/providers/mock.ts`**

```ts
import type { CompletionRequest, CompletionResult, Provider } from "../types";
import { mockIntent, mockSchema, mockAppSpec } from "../mock-fixtures";

function tokens(s: string): number { return Math.max(1, Math.ceil(s.length / 4)); }

export class MockProvider implements Provider {
  readonly name = "mock";
  supports(model: string): boolean { return model === "mock"; }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    let obj: unknown = {};
    if (req.stage === "intent") obj = mockIntent(req.user);
    else if (req.stage === "schema") obj = mockSchema(req.user); // user carries serialized intent
    else if (req.stage === "appspec") obj = mockAppSpec(req.user);

    let text = JSON.stringify(obj, null, 2);
    switch (req.fault) {
      case "malformed": text = text.slice(0, -3) + ",,, }"; break;
      case "truncated": text = text.slice(0, Math.floor(text.length * 0.6)); break;
      case "garbage": text = "Sure! Here is your JSON:\n" + text + "\nHope that helps!"; break;
      case "missing_field": text = JSON.stringify(stripFirstField(obj)); break;
      case "bad_ref": text = injectBadRef(text); break;
      default: break;
    }
    return { text, usage: { promptTokens: tokens(req.system + req.user), completionTokens: tokens(text) }, model: "mock", provider: "mock" };
  }
}
// helpers stripFirstField / injectBadRef implemented in mock-fixtures and imported,
// or inline here. For appspec bad_ref: replace first page "entity" value with "Ghost".
```
(Wire `stripFirstField` and `injectBadRef` — small deterministic helpers. For `intent`/`schema`/`appspec`, the mock receives the *serialized upstream object* in `req.user` for stages 2/3; the gateway passes it. Keep this consistent with how the pipeline builds prompts: the pipeline passes the upstream JSON in the user message, and the mock parses it back out — if parse fails it falls back to a default fixture.)

- [ ] **Step 5: Run — expect PASS; typecheck**
- [ ] **Step 6: Commit**

### Task 7: Real provider adapters (OpenAI + fetch-based others)

**Files:** Create `lib/gateway/providers/openai.ts`, `anthropic.ts`, `groq.ts`, `gemini.ts`, `openrouter.ts`; Test `lib/gateway/providers/openai.test.ts`

Real network calls are NOT tested (no keys in CI). Test only request shaping / error mapping via a fake fetch. OpenAI uses the SDK; the rest use `fetch` to their REST endpoints. All map `429`/`5xx` to `ProviderHttpError`.

- [ ] **Step 1: Write failing test (error mapping with injected fetch)**

```ts
import { describe, it, expect } from "vitest";
import { GroqProvider } from "@/lib/gateway/providers/groq";
import { ProviderHttpError } from "@/lib/gateway/types";

describe("GroqProvider error mapping", () => {
  it("throws ProviderHttpError on 429", async () => {
    const fakeFetch = async () => new Response("rate limited", { status: 429 });
    const p = new GroqProvider("key", fakeFetch as typeof fetch);
    await expect(p.complete({ system: "", user: "x", model: "llama-3.3-70b-versatile" }))
      .rejects.toBeInstanceOf(ProviderHttpError);
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement adapters.** Each adapter:
  - constructor `(apiKey: string, fetchImpl: typeof fetch = fetch)` (OpenAI: `(apiKey, client?)`).
  - `supports(model)` checks a known-prefix set.
  - `complete()` posts `{ system, user }` as messages, parses provider-specific usage into `{promptTokens, completionTokens}`, returns `CompletionResult`.
  - Non-2xx → `throw new ProviderHttpError(status, body)`.

`groq.ts` (template the others follow — OpenAI-compatible `chat/completions`):
```ts
import type { CompletionRequest, CompletionResult, Provider } from "../types";
import { ProviderHttpError } from "../types";

export class GroqProvider implements Provider {
  readonly name = "groq";
  constructor(private apiKey: string, private fetchImpl: typeof fetch = fetch) {}
  supports(model: string): boolean { return model.startsWith("llama") || model.startsWith("mixtral"); }
  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const res = await this.fetchImpl("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model: req.model, temperature: req.temperature ?? 0.2,
        max_tokens: req.maxTokens ?? 2048,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: req.system }, { role: "user", content: req.user }],
      }),
    });
    if (!res.ok) throw new ProviderHttpError(res.status, await res.text());
    const json = await res.json() as {
      choices: { message: { content: string } }[];
      usage?: { prompt_tokens: number; completion_tokens: number };
    };
    return {
      text: json.choices[0]?.message.content ?? "",
      usage: { promptTokens: json.usage?.prompt_tokens ?? 0, completionTokens: json.usage?.completion_tokens ?? 0 },
      model: req.model, provider: this.name,
    };
  }
}
```
- `openrouter.ts`: same shape, base `https://openrouter.ai/api/v1/chat/completions`, name `openrouter`, `supports` returns true for any `*/*` id.
- `gemini.ts`: POST `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, body `{ contents:[{role:"user",parts:[{text: system+"\n\n"+user}]}], generationConfig:{responseMimeType:"application/json"} }`; usage from `usageMetadata` (`promptTokenCount`,`candidatesTokenCount`).
- `anthropic.ts`: POST `https://api.anthropic.com/v1/messages`, headers `x-api-key`, `anthropic-version: 2023-06-01`; body `{ model, max_tokens, system, messages:[{role:"user",content:user}] }`; text from `content[0].text`, usage from `usage.input_tokens/output_tokens`.
- `openai.ts`: use `openai` SDK `new OpenAI({apiKey})`, `chat.completions.create({ model, response_format:{type:"json_object"}, messages })`; accept optional injected client for testing.

- [ ] **Step 4: Run — expect PASS; typecheck**
- [ ] **Step 5: Commit**

### Task 8: Gateway (selection, retry, OpenRouter fallback, escalation, cost)

**Files:** Create `lib/gateway/gateway.ts`; Test `lib/gateway/gateway.test.ts`

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { Gateway } from "@/lib/gateway/gateway";
import { ProviderHttpError, type Provider, type CompletionResult } from "@/lib/gateway/types";

function fixed(name: string, text: string): Provider {
  return { name, supports: () => true,
    complete: async (): Promise<CompletionResult> => ({ text, usage: { promptTokens: 10, completionTokens: 10 }, model: "m", provider: name }) };
}
function failing(name: string, status: number): Provider {
  return { name, supports: () => true, complete: async () => { throw new ProviderHttpError(status, "boom"); } };
}

describe("Gateway", () => {
  it("uses the primary provider when it succeeds", async () => {
    const g = new Gateway({ openai: fixed("openai", "{\"ok\":1}") });
    const r = await g.run({ provider: "openai", model: "gpt-4o" }, { system: "", user: "x" });
    expect(r.result.text).toContain("ok");
    expect(r.cost.usd).toBeGreaterThanOrEqual(0);
  });
  it("falls back to OpenRouter on 429", async () => {
    const g = new Gateway({ openai: failing("openai", 429), openrouter: fixed("openrouter", "{\"viaOR\":1}") });
    const r = await g.run({ provider: "openai", model: "gpt-4o" }, { system: "", user: "x" });
    expect(r.result.provider).toBe("openrouter");
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement `Gateway`**
  - Constructor takes a `Record<string, Provider>` registry (built by a factory `buildGateway()` that reads env keys + mock).
  - `run(ref: ModelRef, req)`: call provider; on `ProviderHttpError` with `429`/`5xx`, retry once via OpenRouter using `OPENROUTER_EQUIVALENT[ref.model]`; if OpenRouter unavailable/also fails, throw. Returns `{ result, cost }` where cost uses `estimateCost(result.model, usage…)` keyed by the original routed model id (fallback maps to its own cost row, default 0).
  - Expose `has(provider)` so factory can wire only configured providers.

- [ ] **Step 4: Implement `buildGateway()`** in same file: instantiate MockProvider always; add real providers when their env key exists; if `useMock()` return a registry that routes everything to mock (override `run` to ignore ref.provider and use mock). Simplemost: when `useMock()`, the factory returns providers map `{ mock }` and Gateway, when a ref's provider is missing, falls back to `mock`.
- [ ] **Step 5: Run — expect PASS; typecheck**
- [ ] **Step 6: Commit**

---

## Phase 3 — Validation engine

### Task 9: Validation errors + per-stage structural validators

**Files:** Create `lib/validation/errors.ts`, `lib/validation/index.ts`; Test `lib/validation/structural.test.ts`

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { validateIntent, validateSchema } from "@/lib/validation";

describe("structural validation", () => {
  it("returns errors (not throw) for bad intent", () => {
    const r = validateIntent({ appName: "" });
    expect(r.valid).toBe(false);
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.errors[0].code).toBe("schema");
  });
  it("flags an entity missing tenantId", () => {
    const data = [{ name: "Lead", tableName: "lead",
      fields: [{ name: "id", type: "uuid", nullable: false, isRelation: false, isPrimary: true, isUnique: true }],
      relations: [] }];
    const r = validateSchema(data);
    expect(r.valid).toBe(false);
    expect(r.errors.some(e => e.code === "missing_tenant_id")).toBe(true);
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement `errors.ts`**

```ts
export type ValidationCode =
  | "schema" | "missing_field" | "missing_tenant_id" | "relation_unresolved"
  | "relation_asymmetric" | "page_without_api" | "page_entity_unresolved"
  | "workflow_entity_unresolved" | "auth_unknown_role"
  | "hook_unregistered_integration" | "workflow_invalid_action" | "hook_invalid";

export interface ValidationError {
  code: ValidationCode;
  path: string;
  message: string;
  /** machine hint used by the repair engine to act deterministically */
  hint?: Record<string, unknown>;
}
export interface ValidationResult { valid: boolean; errors: ValidationError[]; }
export const ok = (): ValidationResult => ({ valid: true, errors: [] });
export const fail = (errors: ValidationError[]): ValidationResult => ({ valid: errors.length === 0, errors });
```

- [ ] **Step 4: Implement `index.ts`** with `validateIntent`, `validateSchema`, `validateAppSpec` (latter completed in Task 10):
  - `validateIntent(raw)`: `AppIntentSchema.safeParse`; map Zod issues → `{code:"schema", path, message}`.
  - `validateSchema(raw)`: Zod parse first; then for each entity require a field named `tenantId` (`missing_tenant_id`); then relation resolution + bidirectional consistency:
    - every `relation.target` must be an entity name (`relation_unresolved`, hint `{entity, target}`).
    - bidirectional: a `belongsTo A->B` requires `B` to have a `hasMany`/`hasOne` back to `A`; a `hasMany A->B` requires `B` `belongsTo A`. Missing reciprocal → `relation_asymmetric` with hint `{from, to, expected}`.
- [ ] **Step 5: Run — expect PASS; typecheck**
- [ ] **Step 6: Commit**

### Task 10: Cross-layer AppSpec validation

**Files:** Modify `lib/validation/index.ts`; Test `lib/validation/appspec.test.ts`

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { validateAppSpec } from "@/lib/validation";
import { getRegistry } from "@/lib/integrations/registry";

const schema = [{ name: "Lead", tableName: "lead",
  fields: [{ name: "id", type: "uuid", nullable: false, isRelation: false, isPrimary: true, isUnique: true },
           { name: "tenantId", type: "uuid", nullable: false, isRelation: false, isPrimary: false, isUnique: false }],
  relations: [] }];

const base = {
  pages: [{ name: "Leads", route: "/leads", layout: "list", entity: "Lead", components: ["table"] }],
  apiEndpoints: [{ path: "/api/leads", method: "GET", handler: "list", entity: "Lead", authRequired: true, rateLimit: false }],
  authRules: { roles: ["admin"], permissions: { Lead: { admin: ["read"] } } },
  integrationHooks: ["slack"],
  workflowStubs: [],
};

describe("validateAppSpec cross-layer", () => {
  it("passes a coherent spec", () => {
    expect(validateAppSpec(base, schema, getRegistry()).valid).toBe(true);
  });
  it("flags a page with no API", () => {
    const bad = structuredClone(base);
    bad.pages.push({ name: "Deals", route: "/deals", layout: "list", entity: "Deal", components: ["table"] });
    const r = validateAppSpec(bad, schema, getRegistry());
    expect(r.errors.some(e => e.code === "page_without_api")).toBe(true);
    expect(r.errors.some(e => e.code === "page_entity_unresolved")).toBe(true);
  });
  it("flags an unregistered integration hook", () => {
    const bad = structuredClone(base); bad.integrationHooks = ["myspace"];
    const r = validateAppSpec(bad, schema, getRegistry());
    expect(r.errors.some(e => e.code === "hook_unregistered_integration")).toBe(true);
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement `validateAppSpec(raw, schema, registry)`**
  - Zod parse → `schema` errors.
  - entity name set from `schema`. Each page.entity, endpoint.entity, workflow.trigger.entity ∈ set, else `page_entity_unresolved`/`workflow_entity_unresolved` (hint carries the bad name + valid names).
  - page↔API: every page needs ≥1 endpoint whose `entity === page.entity`, else `page_without_api` (hint `{entity}`).
  - authRules: every role used in `permissions` must be in `roles`; else `auth_unknown_role`.
  - integrationHooks: each id must be a registry id (`hook_unregistered_integration`).
  - workflowStubs: `integration` must be registered (`hook_unregistered_integration`) and `action` must be a valid action id for it (`workflow_invalid_action`); `integration` should also appear in `integrationHooks` (auto-fixable in repair).
- [ ] **Step 4: Run — expect PASS; typecheck**
- [ ] **Step 5: Commit**

---

## Phase 4 — Integration registry

### Task 11: Integration registry (7 full + 7 stubbed)

**Files:** Create `lib/integrations/registry.ts`; Test `lib/integrations/registry.test.ts`

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { getRegistry, getIntegration, isValidAction } from "@/lib/integrations/registry";
import { IntegrationDefSchema } from "@/lib/types/integrations";

describe("registry", () => {
  it("every entry is schema-valid", () => {
    for (const def of getRegistry()) expect(IntegrationDefSchema.safeParse(def).success).toBe(true);
  });
  it("has the 7 fully-implemented integrations", () => {
    const ids = getRegistry().filter(d => d.implemented).map(d => d.id);
    for (const id of ["slack","whatsapp","gmail","stripe","jira","google_sheets","webhook"]) expect(ids).toContain(id);
  });
  it("validates actions per integration", () => {
    expect(isValidAction("slack", "send_message")).toBe(true);
    expect(isValidAction("slack", "launch_rocket")).toBe(false);
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement registry.** Array of `IntegrationDef`. Fully implemented (`implemented:true`) with correct `authType`, real trigger events, and actions with `inputSchema`/`outputSchema` payload shapes:
  - **slack** (oauth2): actions `send_message {channel,text}`, `send_dm {userId,text}`, `post_block {channel,blocks}`.
  - **whatsapp** (api_key, via Twilio): `send_template_message {to,template,variables}`, `send_notification {to,body}`.
  - **gmail** (oauth2): `send_email {to,subject,body}`, `create_calendar_event {title,start,end}`.
  - **stripe** (api_key): `create_customer {email,name}`, `charge {customerId,amountCents,currency}`, `issue_refund {chargeId,amountCents}`.
  - **jira** (api_key): `create_issue {project,summary,description,issueType}`, `update_status {issueKey,status}`, `add_comment {issueKey,body}`.
  - **google_sheets** (oauth2): `append_row {spreadsheetId,range,values}`, `update_cell {spreadsheetId,cell,value}`.
  - **webhook** (webhook_secret): `post {url,payload,hmac}`.
  - Stubbed (`implemented:false`, same shape, minimal actions, note in description "not yet implemented"): salesforce, hubspot, notion, airtable, twilio_sms, github, zapier.
  - Helpers: `getRegistry()`, `getIntegration(id)`, `isValidAction(id, actionId)`, `INTEGRATION_ALIASES` mapping prompt words → ids (`email→gmail`, `sheets→google_sheets`, etc.).
- [ ] **Step 4: Run — expect PASS; typecheck**
- [ ] **Step 5: Commit**

### Task 12: Workflow-stub builder

**Files:** Create `lib/integrations/workflow-stubs.ts`; Test `lib/integrations/workflow-stubs.test.ts`

Deterministically build ≥1 workflowStub per requested integration, choosing a trigger
entity from the schema and the integration's first action, with field→payload mapping.

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { buildWorkflowStubs } from "@/lib/integrations/workflow-stubs";

const schema = [{ name: "Deal", tableName: "deal",
  fields: [{ name:"id",type:"uuid",nullable:false,isRelation:false,isPrimary:true,isUnique:true },
           { name:"status",type:"string",nullable:false,isRelation:false,isPrimary:false,isUnique:false },
           { name:"tenantId",type:"uuid",nullable:false,isRelation:false,isPrimary:false,isUnique:false }],
  relations: [] }];

describe("buildWorkflowStubs", () => {
  it("creates a stub per requested integration referencing valid action + entity", () => {
    const stubs = buildWorkflowStubs(["whatsapp"], schema, "notify when a deal closes");
    expect(stubs.length).toBeGreaterThanOrEqual(1);
    expect(stubs[0].integration).toBe("whatsapp");
    expect(stubs[0].trigger.entity).toBe("Deal");
    expect(Object.keys(stubs[0].payload).length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement.** For each requested integration id (resolve via aliases, skip unknown): pick trigger entity = entity whose name appears in the prompt near the integration mention, else first entity. Choose `event`: `status_changed` if entity has a `status` field and prompt implies closure/approval, else `created`. `action` = integration's first action id. `payload` = map a few entity fields to action input keys. Return `WorkflowStub[]`.
- [ ] **Step 4: Run — expect PASS; typecheck**
- [ ] **Step 5: Commit**

---

## Phase 5 — Repair engine (graded core)

### Task 13: Repair logger + structural repair

**Files:** Create `lib/repair/log.ts`, `lib/repair/structural.ts`; Test `lib/repair/structural.test.ts`

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { structuralRepair } from "@/lib/repair/structural";

describe("structuralRepair", () => {
  it("salvages a code-fenced JSON object", () => {
    const r = structuralRepair("Here you go:\n```json\n{\"a\":1}\n```");
    expect(r.recovered).toEqual({ a: 1 });
  });
  it("closes a truncated object with typed defaults", () => {
    const r = structuralRepair('{"appName":"X","features":["a"');
    expect(r.recovered).not.toBeNull();
  });
  it("returns null when nothing is salvageable", () => {
    expect(structuralRepair("total garbage no braces").recovered).toBeNull();
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement `log.ts`** — `RepairLogger` collecting `RepairLogEntry[]` with `record(entry)` and `entries()`.
- [ ] **Step 4: Implement `structural.ts`** — `structuralRepair(text): { recovered: unknown | null; note: string }`:
  1. strip code fences / leading prose (regex find first `{` … balance braces to matching `}`).
  2. `JSON.parse` the candidate; on success return it.
  3. if unbalanced/truncated: progressively trim trailing chars and append closing `]`/`}` to balance brackets; attempt parse each time; cap attempts.
  4. return `{recovered:null}` if no `{`/`[` present.
- [ ] **Step 5: Run — expect PASS; typecheck**
- [ ] **Step 6: Commit**

### Task 14: Field repair + consistency repair

**Files:** Create `lib/repair/field.ts`, `lib/repair/consistency.ts`; Test `lib/repair/consistency.test.ts`

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { consistencyRepair } from "@/lib/repair/consistency";
import { getRegistry } from "@/lib/integrations/registry";

const schema = [{ name:"Lead", tableName:"lead",
  fields:[{name:"id",type:"uuid",nullable:false,isRelation:false,isPrimary:true,isUnique:true},
          {name:"tenantId",type:"uuid",nullable:false,isRelation:false,isPrimary:false,isUnique:false}],
  relations:[] }];

describe("consistencyRepair", () => {
  it("synthesizes a missing API endpoint for a page", () => {
    const spec = { pages:[{name:"Leads",route:"/leads",layout:"list",entity:"Lead",components:["table"]}],
      apiEndpoints:[], authRules:{roles:["admin"],permissions:{Lead:{admin:["read"]}}},
      integrationHooks:[], workflowStubs:[] };
    const r = consistencyRepair(spec, schema, getRegistry());
    expect(r.spec.apiEndpoints.some(e => e.entity === "Lead")).toBe(true);
    expect(r.changed).toBe(true);
  });
  it("drops a hook referencing an unregistered integration", () => {
    const spec = { pages:[], apiEndpoints:[], authRules:{roles:["admin"],permissions:{}},
      integrationHooks:["myspace","slack"], workflowStubs:[] };
    const r = consistencyRepair(spec, schema, getRegistry());
    expect(r.spec.integrationHooks).toEqual(["slack"]);
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement `field.ts`** — `fieldRepair(obj, code, path, hint)`: supply typed defaults for a missing/mistyped terminal field (string→"", array→[], boolean→false, object→{}); for schema entities missing `tenantId`, insert a `tenantId` uuid field. Returns `{ obj, changed }`.
- [ ] **Step 4: Implement `consistency.ts`** — `consistencyRepair(spec, schema, registry): { spec, changed }`. Deterministic fixes:
  - page.entity not in schema → drop the page (and note) OR repoint to closest-name match if unambiguous.
  - page with no API → synthesize `GET /api/<tableName>` list endpoint bound to that entity.
  - integrationHooks unregistered → drop them.
  - workflowStub.integration unregistered → drop the stub; invalid action → repoint to integration's first valid action.
  - workflowStub.trigger.entity not in schema → repoint to first entity.
  - integration used in a stub but missing from hooks → add to hooks.
  - relation asymmetry (schema repair variant) → add the reciprocal relation. (Expose `consistencyRepairSchema(schema)` too.)
- [ ] **Step 5: Run — expect PASS; typecheck**
- [ ] **Step 6: Commit**

### Task 15: Repair orchestrator

**Files:** Create `lib/repair/repair.ts`; Test `lib/repair/repair.test.ts`

Orchestrates: given invalid raw text/object + ValidationResult + context, pick strategy by
error code, apply, re-validate, log each attempt; escalate (signal caller to re-prompt /
bump model tier) only after deterministic strategies are exhausted.

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { repairStage } from "@/lib/repair/repair";
import { validateAppSpec } from "@/lib/validation";
import { getRegistry } from "@/lib/integrations/registry";
import { RepairLogger } from "@/lib/repair/log";

const schema = [{ name:"Lead", tableName:"lead",
  fields:[{name:"id",type:"uuid",nullable:false,isRelation:false,isPrimary:true,isUnique:true},
          {name:"tenantId",type:"uuid",nullable:false,isRelation:false,isPrimary:false,isUnique:false}],
  relations:[] }];

describe("repairStage (appspec)", () => {
  it("repairs a page-without-api spec deterministically and logs it", () => {
    const broken = { pages:[{name:"Leads",route:"/leads",layout:"list",entity:"Lead",components:["table"]}],
      apiEndpoints:[], authRules:{roles:["admin"],permissions:{Lead:{admin:["read"]}}},
      integrationHooks:[], workflowStubs:[] };
    const logger = new RepairLogger();
    const r = repairStage({ stage:"appspec", raw: JSON.stringify(broken), schema, registry:getRegistry(), logger });
    expect(r.outcome).toBe("repaired");
    expect(validateAppSpec(r.value, schema, getRegistry()).valid).toBe(true);
    expect(logger.entries().length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement `repairStage(input)`**:
  - Step A: if `raw` is a string, run `structuralRepair`; log `structural` (repaired/failed). Use recovered object going forward (or the parsed object if already valid JSON).
  - Step B: validate for the stage (`validateIntent|validateSchema|validateAppSpec`). If valid → return `{outcome:"repaired"|"noop", value}`.
  - Step C: for each error, dispatch: `missing_*`/`schema` field issues → `fieldRepair`; relation_* → `consistencyRepairSchema`; appspec cross-layer codes → `consistencyRepair`. Log each with its `strategy` and `outcome`.
  - Step D: re-validate. If now valid → `repaired`. If still invalid and attempts remain → return `{outcome:"escalated", value, remainingErrors}` so the pipeline re-prompts (same model, then next tier). Never throw.
  - Returns `{ outcome:"repaired"|"escalated"|"failed", value, remainingErrors? }`.
- [ ] **Step 4: Run — expect PASS; typecheck**
- [ ] **Step 5: Commit**

---

## Phase 6 — Pipeline orchestration

### Task 16: Prompt builders

**Files:** Create `lib/pipeline/prompts.ts`; Test `lib/pipeline/prompts.test.ts`

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { intentPrompt, schemaPrompt, appSpecPrompt, fieldCorrectionPrompt } from "@/lib/pipeline/prompts";

describe("prompts", () => {
  it("intent prompt names the appType enum and JSON-only rule", () => {
    const p = intentPrompt("Build a CRM");
    expect(p.system).toMatch(/crm/);
    expect(p.system.toLowerCase()).toContain("json");
    expect(p.user).toContain("Build a CRM");
  });
  it("schema prompt requires tenantId", () => {
    expect(schemaPrompt({ appName:"X", appType:"crm", features:[], entities:["Lead"], integrations_requested:[], assumptions:[], clarification_required:false }).system).toMatch(/tenantId/);
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement** four builders returning `{system, user}`:
  - `intentPrompt(prompt)`: system lists the 8 appType enum values, the exact AppIntent JSON keys, "respond with ONLY valid JSON, no prose", and the assumptions policy (vague → document assumptions, overscoped → reduce to MVP + record cuts, conflicting → choose one + record decision). user = the raw prompt.
  - `schemaPrompt(intent)`: system describes EntitySchema shape, snake_case tableName, **every entity must include a tenantId uuid field**, bidirectionally consistent relations; user = `JSON.stringify(intent)`.
  - `appSpecPrompt(schema, intent)`: system describes AppSpec shape, "every page must have a matching API endpoint", workflowStubs per requested integration referencing registry ids; user = `JSON.stringify({schema, integrations: intent.integrations_requested})`.
  - `fieldCorrectionPrompt(stage, errors)`: narrow re-prompt listing only the failing fields to fix.
- [ ] **Step 4: Run — expect PASS; typecheck**
- [ ] **Step 5: Commit**

### Task 17: Stage runners

**Files:** Create `lib/pipeline/stage1-intent.ts`, `stage2-schema.ts`, `stage3-appspec.ts`; Test `lib/pipeline/stage1-intent.test.ts`

Each stage: build prompt → gateway.run(routed model) → validate → repair if invalid →
on escalate, re-prompt (field-correction, same model; then escalation model) up to
`maxRepairAttempts` → produce typed output + cost + repair log. Uses injected gateway so
tests run on the mock.

- [ ] **Step 1: Write failing test (mock gateway end-to-end for stage 1)**

```ts
import { describe, it, expect } from "vitest";
import { runIntentStage } from "@/lib/pipeline/stage1-intent";
import { buildGateway } from "@/lib/gateway/gateway";
import { RepairLogger } from "@/lib/repair/log";

describe("runIntentStage (mock)", () => {
  it("produces a valid AppIntent with documented assumptions for a vague prompt", async () => {
    process.env.USE_MOCK_PROVIDER = "true";
    const g = buildGateway();
    const r = await runIntentStage("An app.", g, new RepairLogger());
    expect(r.intent.appType).toBeDefined();
    expect(r.intent.assumptions.length).toBeGreaterThan(0);
    expect(r.cost.usd).toBeGreaterThanOrEqual(0);
  });
  it("recovers when the model returns malformed JSON (fault injection)", async () => {
    process.env.USE_MOCK_PROVIDER = "true";
    const g = buildGateway();
    const r = await runIntentStage("Build a CRM with whatsapp", g, new RepairLogger(), { fault: "malformed" });
    expect(r.intent.appType).toBeDefined();
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement stage runners** (`stage1` shown; 2/3 analogous, passing upstream object through `req.user`, validating with their validator, repairing with the relevant context, and stage3 also running `buildWorkflowStubs` to guarantee ≥1 stub per requested integration and merging registry-derived `integrationHooks`):

```ts
import type { Gateway } from "@/lib/gateway/gateway";
import { ROUTING } from "@/lib/gateway/routing.config";
import { intentPrompt, fieldCorrectionPrompt } from "./prompts";
import { validateIntent } from "@/lib/validation";
import { repairStage } from "@/lib/repair/repair";
import { AppIntentSchema, type AppIntent } from "@/lib/types/intent";
import type { RepairLogger } from "@/lib/repair/log";
import type { CostRecord } from "@/lib/types/jobs";

interface Opts { fault?: import("@/lib/gateway/types").CompletionRequest["fault"]; }

export async function runIntentStage(prompt: string, gw: Gateway, logger: RepairLogger, opts: Opts = {}) {
  const route = ROUTING.intent;
  const p = intentPrompt(prompt);
  const started = Date.now();
  let cost = { usd: 0 } as CostRecord & { usd: number };
  const refs = [route.primary, route.escalation];

  for (let attempt = 0; attempt <= route.maxRepairAttempts; attempt++) {
    const ref = refs[Math.min(attempt, refs.length - 1)]!;
    const { result, cost: c } = await gw.run(ref, {
      system: p.system,
      user: attempt === 0 ? p.user : `${p.user}\n\n${fieldCorrectionPrompt("intent", []).user}`,
      stage: "intent", model: ref.model, fault: attempt === 0 ? opts.fault : "none",
    });
    cost = c;
    const repaired = repairStage({ stage: "intent", raw: result.text, logger });
    if (repaired.outcome !== "failed") {
      const parsed = AppIntentSchema.safeParse(repaired.value);
      if (parsed.success) {
        return { intent: parsed.data as AppIntent, cost, latencyMs: Date.now() - started, retries: attempt };
      }
    }
  }
  // last resort: mock-derived default so pipeline never dead-ends (documented policy)
  throw new Error("intent stage failed after escalation");
}
```
(For stage 2: validate tenantId/relations, repair with `consistencyRepairSchema`. For stage 3: after a valid AppSpec, call `buildWorkflowStubs(intent.integrations_requested, schema, prompt)` and union with model stubs; ensure `integrationHooks` includes every stub integration; re-validate.)

- [ ] **Step 4: Run — expect PASS; typecheck**
- [ ] **Step 5: Commit**

### Task 18: Pipeline orchestrator + job store

**Files:** Create `lib/jobs/store.ts`, `lib/pipeline/pipeline.ts`; Test `lib/pipeline/pipeline.test.ts`

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect } from "vitest";
import { JobStore } from "@/lib/jobs/store";
import { runPipeline } from "@/lib/pipeline/pipeline";

describe("runPipeline (mock)", () => {
  it("produces a complete job with all three stages and a coherent AppSpec", async () => {
    process.env.USE_MOCK_PROVIDER = "true";
    const store = new JobStore();
    const job = store.create("Build a CRM for real estate. WhatsApp notification when a deal closes.");
    await runPipeline(job.id, store);
    const done = store.get(job.id)!;
    expect(done.status).toBe("complete");
    expect(done.appSpec).toBeDefined();
    expect(done.costs.length).toBe(3);
    expect(done.appSpec!.workflowStubs.some(w => w.integration === "whatsapp")).toBe(true);
    expect(done.events.at(-1)?.type).toBe("generation_complete");
  });
});
```

- [ ] **Step 2: Run — expect FAIL**
- [ ] **Step 3: Implement `JobStore`** — `Map<string, Job>`; `create(prompt)`, `get(id)`, `append(id, event)` (assigns `seq`, pushes to `job.events`, notifies subscribers), `subscribe(id, cb)` returning unsubscribe, `eventsSince(id, lastSeq)` for SSE replay, plus setters for intent/schema/appSpec/costs/repairLog/status/stage records.
- [ ] **Step 4: Implement `runPipeline(jobId, store)`** — sequentially run stage1→2→3 via the runners; before each: mark stage running + `append(stage_start)`; after success: set latency, `append(stage_complete, partial)`; on thrown failure: mark failed, `append(stage_failed, error+repairLog)`, set job failed, stop. After stage3: set job complete, `append(generation_complete)`. Accumulate costs + repairLog onto the job. Build one Gateway + one RepairLogger per run.
- [ ] **Step 5: Run — expect PASS; typecheck**
- [ ] **Step 6: Commit**

---

## Phase 7 — API routes

### Task 19: generate + status + integrations routes

**Files:** Create `app/api/generate/route.ts`, `app/api/generate/[jobId]/route.ts`, `app/api/integrations/route.ts`; a shared `lib/jobs/singleton.ts` (process-wide store)

- [ ] **Step 1: Implement `lib/jobs/singleton.ts`**

```ts
import { JobStore } from "./store";
const g = globalThis as unknown as { __jobStore?: JobStore };
export const jobStore = g.__jobStore ?? (g.__jobStore = new JobStore());
```

- [ ] **Step 2: Implement `POST /api/generate`**

```ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { jobStore } from "@/lib/jobs/singleton";
import { runPipeline } from "@/lib/pipeline/pipeline";

export const runtime = "nodejs";
const Body = z.object({ prompt: z.string().min(1) });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "prompt required" }, { status: 400 });
  const job = jobStore.create(parsed.data.prompt);
  void runPipeline(job.id, jobStore); // fire-and-forget; SSE/status track progress
  return NextResponse.json({ jobId: job.id });
}
```

- [ ] **Step 3: Implement `GET /api/generate/[jobId]`** — return `{ status, appSpec|null, error|null, repairLog, costs (with totals USD), latencyByStage, stages }` or 404.
- [ ] **Step 4: Implement `GET /api/integrations`** — `return NextResponse.json(getRegistry())`.
- [ ] **Step 5: Manual verify** — `npm run dev`, then:
  ```bash
  curl -s -XPOST localhost:3000/api/generate -H 'content-type: application/json' -d '{"prompt":"Build a CRM. WhatsApp when a deal closes."}'
  # -> {"jobId":"..."}; then GET /api/generate/<id> shows complete + appSpec
  curl -s localhost:3000/api/integrations | head
  ```
  Expected: jobId returned; status reaches `complete`; integrations list returned.
- [ ] **Step 6: Commit**

### Task 20: SSE stream + manual repair route

**Files:** Create `app/api/generate/[jobId]/stream/route.ts`, `app/api/generate/[jobId]/repair/route.ts`

- [ ] **Step 1: Implement SSE stream** (`runtime="nodejs"`, replay then live):

```ts
import { jobStore } from "@/lib/jobs/singleton";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  const job = jobStore.get(jobId);
  if (!job) return new Response("not found", { status: 404 });
  const encoder = new TextEncoder();
  const lastSeqHeader = _req.headers.get("last-event-id");
  let lastSeq = lastSeqHeader ? Number(lastSeqHeader) : -1;

  const stream = new ReadableStream({
    start(controller) {
      const send = (e: { seq: number }) => {
        controller.enqueue(encoder.encode(`id: ${e.seq}\nevent: message\ndata: ${JSON.stringify(e)}\n\n`));
        lastSeq = e.seq;
      };
      for (const e of jobStore.eventsSince(jobId, lastSeq)) send(e); // replay
      const current = jobStore.get(jobId)!;
      if (current.status !== "running") { controller.close(); return; }
      const unsub = jobStore.subscribe(jobId, (e) => {
        send(e);
        if (e.type === "generation_complete" || e.type === "stage_failed" && jobStore.get(jobId)!.status === "failed") {
          unsub(); controller.close();
        }
      });
    },
  });
  return new Response(stream, { headers: {
    "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive",
  }});
}
```

- [ ] **Step 2: Implement `POST /api/generate/[jobId]/repair`** — accept `{ stage, errorHint }`; re-run validation on that stage's stored output, run `repairStage` with the hint, store the result + append a repair log entry; return the repair outcome + updated output. 404 if no job/stage output.
- [ ] **Step 3: Manual verify SSE**:
  ```bash
  curl -N localhost:3000/api/generate/<id>/stream
  ```
  Expected: replayed `stage_start`/`stage_complete` events then `generation_complete`, stream closes.
- [ ] **Step 4: Commit**

---

## Phase 8 — Frontend

### Task 21: Frontend components + page wiring

**Files:** Create `app/components/PromptInput.tsx`, `StageProgress.tsx`, `AppSpecPanel.tsx`, `ErrorPanel.tsx`, `IntegrationPanel.tsx`; rewrite `app/page.tsx` (client component)

No TDD here (UI); verify by running. Keep Tailwind, no animations, no marketing.

- [ ] **Step 1: Implement `page.tsx`** (`"use client"`): textarea + submit → `POST /api/generate` → open `EventSource('/api/generate/<id>/stream')` → update stage statuses from events → on `generation_complete`, `GET /api/generate/<id>` for full result. Fetch `/api/integrations` on mount. Render the 4 panels.
- [ ] **Step 2: Implement `StageProgress`** — three rows (Intent/Schema/AppSpec) with status pill (running/complete/failed) + latency ms.
- [ ] **Step 3: Implement `AppSpecPanel`** — entities+fields as a readable list; pages and apiEndpoints as HTML tables; integrationHooks + workflowStubs listed by name (stub shows trigger entity/event + integration + action). No `<pre>` JSON dump.
- [ ] **Step 4: Implement `ErrorPanel`** — render repairLog entries: error code, strategy attempted, outcome; plus any job error.
- [ ] **Step 5: Implement `IntegrationPanel`** — list registry: displayName, authType, implemented/stubbed badge, action ids.
- [ ] **Step 6: Verify in browser** — `npm run dev`, submit prompt #1, watch stages update live, see AppSpec render, integration panel populated. Submit "An app." → completes with assumptions shown. Then verify the run skill / take a screenshot.
- [ ] **Step 7: Commit**

---

## Phase 9 — Evaluation suite + docs

### Task 22: Eval runner (12 prompts) + log + summary

**Files:** Create `eval/prompts.ts`, `eval/run.ts`; output `evaluation-log.json`, `EVALUATION_SUMMARY.md`

- [ ] **Step 1: Implement `eval/prompts.ts`** — array of the 7 standard + 5 edge prompts (verbatim from the task) with ids 1–12.
- [ ] **Step 2: Implement `eval/run.ts`** — for each prompt: build a JobStore, run pipeline (mock by default; real if keys set), measure latency, capture success (job.status==="complete"), failed stage, repair strategies used (from repairLog), retry count (sum of stage retries), est token cost (sum costs.usd), integrations detected (appSpec.integrationHooks). Write `evaluation-log.json` (array of records) and compute the summary.
- [ ] **Step 3: Implement summary generation** — append to `EVALUATION_SUMMARY.md`: success rate, most common failure type, weakest stage, one concrete fix, ≤300 words, with the actual numbers.
- [ ] **Step 4: Run** — `npm run eval`. Expected: 12 records written; standard prompts succeed; edge prompts complete with assumptions (no crashes). Inspect `evaluation-log.json`.
- [ ] **Step 5: Commit** (`git add -A && git commit -m "feat: evaluation suite + log + summary"`)

### Task 23: README + env + deploy notes

**Files:** Create/Modify `README.md`, add `render.yaml`

- [ ] **Step 1: Write `README.md`** — runs locally in <5 min: clone, `npm install`, copy `.env.example`→`.env` (works with zero keys via mock), `npm run dev`, open localhost:3000. Document every env var. Architecture overview (3 stages + gateway + validation + repair + integrations + SSE). Table of integrations: fully implemented (7) vs stubbed (7). Documented scope cuts. How to run the eval (`npm run eval`). How to test repair via mock fault injection.
- [ ] **Step 2: Write `render.yaml`** — web service: `npm install && npm run build`, start `npm run start`, Node env, env var placeholders.
- [ ] **Step 3: Final full check** — `npm run typecheck && npm run test && npm run build`. Expected: all green.
- [ ] **Step 4: Commit** (`git add -A && git commit -m "docs: README + render deploy config"`)

---

## Self-Review notes (coverage)

- Intent/Schema/AppSpec stages → Tasks 16–18. tenantId enforced (Task 9/14/16). Bidirectional relations (Task 9 validate, Task 14 repair).
- Validation layer (structure, types, cross-layer, page↔API, auth roles, integration/action) → Tasks 9–10.
- Repair engine 3 strategies + logging + escalation, no blind retries → Tasks 13–15, 17.
- Multi-provider gateway, 5 real adapters + mock, config routing, OpenRouter 429/5xx fallback, COST_TABLE, cost on status → Tasks 5–8, 19.
- Integration registry (5+ implemented → 7), validation of hooks/actions, workflow stubs with payload mappings, ≥1 per requested integration → Tasks 11–12, 17.
- API: generate/stream(replay)/status/repair/integrations → Tasks 19–20.
- Frontend panels (progress/appspec/error/integration), no JSON dump → Task 21.
- Eval log + 300-word summary with real numbers → Task 22.
- README <5 min + env + implemented-vs-stubbed + deploy → Task 23.
- Strict TS, no any, structured errors not thrown → enforced via tsconfig (Task 0) and validation returning results (Task 9).
