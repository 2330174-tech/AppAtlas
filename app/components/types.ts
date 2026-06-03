// Local client-side TS interfaces mirroring the backend shapes.
// Declared here to avoid pulling server-only zod schemas into client bundles.

export type StageName = "intent" | "schema" | "appspec";
export type StageStatus = "pending" | "running" | "complete" | "failed";

// --- AppSpec ---
export interface Page {
  name: string;
  route: string;
  layout: string;
  entity: string;
  components: string[];
}

export interface ApiEndpoint {
  path: string;
  method: string;
  handler: string;
  entity: string;
  authRequired: boolean;
  rateLimit: boolean;
}

export interface AuthRules {
  roles: string[];
  // entity -> role -> permissions[]
  permissions: Record<string, Record<string, string[]>>;
}

export interface WorkflowTrigger {
  entity: string;
  event: string;
  condition?: string;
}

export interface WorkflowStub {
  name: string;
  integration: string;
  action: string;
  trigger: WorkflowTrigger;
  payload: Record<string, string>;
}

export interface AppSpec {
  pages: Page[];
  apiEndpoints: ApiEndpoint[];
  authRules: AuthRules;
  integrationHooks: string[];
  workflowStubs: WorkflowStub[];
}

// --- DataSchema ---
export interface SchemaField {
  name: string;
  type: string;
  nullable: boolean;
  isRelation: boolean;
  isPrimary: boolean;
  isUnique: boolean;
}

export interface SchemaRelation {
  type: string;
  target: string;
  foreignKey: string;
  onDelete: string;
}

export interface SchemaEntity {
  name: string;
  tableName: string;
  fields: SchemaField[];
  relations: SchemaRelation[];
}

export type DataSchema = SchemaEntity[];

// --- Integrations ---
export interface IntegrationTrigger {
  event: string;
  description: string;
}

export interface IntegrationAction {
  id: string;
  description: string;
  inputSchema: Record<string, string>;
  outputSchema: Record<string, string>;
}

export interface IntegrationDef {
  id: string;
  displayName: string;
  authType: string;
  implemented: boolean;
  triggers: IntegrationTrigger[];
  actions: IntegrationAction[];
}

// --- Repair / errors ---
export type RepairOutcome = "repaired" | "escalated" | "failed";

export interface RepairLogEntry {
  stage: StageName;
  strategy: string;
  errorInput: string;
  outcome: RepairOutcome;
  detail?: string;
  at: string;
}

// --- Job stream events ---
export type JobEventType =
  | "stage_start"
  | "stage_complete"
  | "stage_failed"
  | "generation_complete";

export interface JobEvent {
  type: JobEventType;
  stage?: StageName;
  timestamp: string;
  partial?: unknown;
  error?: string;
  repairLog?: RepairLogEntry[];
  seq: number;
}

// --- Status response (GET /api/generate/:jobId) ---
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

export interface StatusResponse {
  status: "running" | "complete" | "failed";
  error: string | null;
  appSpec: AppSpec | null;
  intent: unknown | null;
  schema: DataSchema | null;
  repairLog: RepairLogEntry[];
  stages: StageRecord[];
  cost: {
    byStage: CostRecord[];
    totalUsd: number;
    totalTokens: number;
    byProvider: Record<string, number>;
  };
  latencyByStage: Record<string, number>;
}

// --- UI-local stage tracking ---
export interface StageUiState {
  status: StageStatus;
  latencyMs?: number;
  error?: string;
}

export type StagesUiState = Record<StageName, StageUiState>;
