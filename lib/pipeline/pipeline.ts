import { buildGateway } from "@/lib/gateway/gateway";
import { RepairLogger } from "@/lib/repair/log";
import { JobStore } from "@/lib/jobs/store";
import { runIntentStage } from "./stage1-intent";
import { runSchemaStage } from "./stage2-schema";
import { runAppSpecStage } from "./stage3-appspec";
import type { CompletionRequest } from "@/lib/gateway/types";
import type { StageName } from "@/lib/types/jobs";

export interface PipelineOpts {
  faults?: Partial<Record<StageName, NonNullable<CompletionRequest["fault"]>>>;
}

/**
 * Orchestrates the 3-stage pipeline (intent -> schema -> appspec) for a job.
 * Emits stage_start / stage_complete / stage_failed / generation_complete
 * events as it runs, records costs + repair log, and persists each stage's
 * partial output to the store. Stops at the first failed stage.
 */
export async function runPipeline(jobId: string, store: JobStore, opts?: PipelineOpts): Promise<void> {
  const job = store.get(jobId);
  if (job === undefined) return;

  const gw = buildGateway();
  const logger = new RepairLogger();
  const prompt = job.prompt;

  // ── Stage 1: intent ─────────────────────────────────────────────────────────
  store.setStage(jobId, "intent", { status: "running", startedAt: new Date().toISOString() });
  store.append(jobId, { type: "stage_start", stage: "intent", timestamp: new Date().toISOString() });
  try {
    const res = await runIntentStage(prompt, gw, logger, { fault: opts?.faults?.intent });
    store.addCost(jobId, res.cost);
    store.setIntent(jobId, res.intent);
    store.setStage(jobId, "intent", {
      status: "complete",
      finishedAt: new Date().toISOString(),
      latencyMs: res.latencyMs,
      retryCount: res.retries,
    });
    store.addRepairLog(jobId, logger.entries());
    store.append(jobId, {
      type: "stage_complete",
      stage: "intent",
      timestamp: new Date().toISOString(),
      partial: res.intent,
      repairLog: logger.entries(),
    });

    // ── Stage 2: schema ─────────────────────────────────────────────────────────
    store.setStage(jobId, "schema", { status: "running", startedAt: new Date().toISOString() });
    store.append(jobId, { type: "stage_start", stage: "schema", timestamp: new Date().toISOString() });
    const schemaRes = await runSchemaStage(res.intent, gw, logger, { fault: opts?.faults?.schema });
    store.addCost(jobId, schemaRes.cost);
    store.setSchema(jobId, schemaRes.schema);
    store.setStage(jobId, "schema", {
      status: "complete",
      finishedAt: new Date().toISOString(),
      latencyMs: schemaRes.latencyMs,
      retryCount: schemaRes.retries,
    });
    store.addRepairLog(jobId, logger.entries());
    store.append(jobId, {
      type: "stage_complete",
      stage: "schema",
      timestamp: new Date().toISOString(),
      partial: schemaRes.schema,
      repairLog: logger.entries(),
    });

    // ── Stage 3: appspec ──────────────────────────────────────────────────────────
    store.setStage(jobId, "appspec", { status: "running", startedAt: new Date().toISOString() });
    store.append(jobId, { type: "stage_start", stage: "appspec", timestamp: new Date().toISOString() });
    const appSpecRes = await runAppSpecStage(schemaRes.schema, res.intent, prompt, gw, logger, { fault: opts?.faults?.appspec });
    store.addCost(jobId, appSpecRes.cost);
    store.setAppSpec(jobId, appSpecRes.appSpec);
    store.setStage(jobId, "appspec", {
      status: "complete",
      finishedAt: new Date().toISOString(),
      latencyMs: appSpecRes.latencyMs,
      retryCount: appSpecRes.retries,
    });
    store.addRepairLog(jobId, logger.entries());
    store.append(jobId, {
      type: "stage_complete",
      stage: "appspec",
      timestamp: new Date().toISOString(),
      partial: appSpecRes.appSpec,
      repairLog: logger.entries(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const failedStage = currentRunningStage(store, jobId);
    if (failedStage !== undefined) {
      store.setStage(jobId, failedStage, { status: "failed", finishedAt: new Date().toISOString() });
    }
    store.setError(jobId, message);
    store.setStatus(jobId, "failed");
    store.addRepairLog(jobId, logger.entries());
    store.append(jobId, {
      type: "stage_failed",
      stage: failedStage,
      timestamp: new Date().toISOString(),
      error: message,
      repairLog: logger.entries(),
    });
    return;
  }

  // ── All three succeeded ───────────────────────────────────────────────────────
  store.setStatus(jobId, "complete");
  store.addRepairLog(jobId, logger.entries());
  const finalJob = store.get(jobId);
  store.append(jobId, {
    type: "generation_complete",
    timestamp: new Date().toISOString(),
    partial: finalJob?.appSpec,
    repairLog: logger.entries(),
  });
}

/** The stage currently marked "running" (the one that threw), if any. */
function currentRunningStage(store: JobStore, jobId: string): "intent" | "schema" | "appspec" | undefined {
  const job = store.get(jobId);
  if (job === undefined) return undefined;
  const running = job.stages.find((s) => s.status === "running");
  return running?.name;
}
