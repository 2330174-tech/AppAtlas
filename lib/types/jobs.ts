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
