import type { Gateway } from "@/lib/gateway/gateway";
import { ROUTING } from "@/lib/gateway/routing.config";
import { schemaPrompt, fieldCorrectionPrompt } from "./prompts";
import { repairStage } from "@/lib/repair/repair";
import type { RepairLogger } from "@/lib/repair/log";
import { getRegistry } from "@/lib/integrations/registry";
import { fieldRepair } from "@/lib/repair/field";
import type { AppIntent } from "@/lib/types/intent";
import { DataSchemaSchema, type DataSchema } from "@/lib/types/schema";
import type { CostRecord } from "@/lib/types/jobs";
import type { StageOpts } from "./stage1-intent";
import type { ValidationError } from "@/lib/validation/errors";

export interface SchemaStageResult {
  schema: DataSchema;
  cost: CostRecord & { usd: number };
  latencyMs: number;
  retries: number;
}

/**
 * Stage 2 runner. Same escalate-and-targeted-reprompt loop as stage 1, but the
 * user message is JSON.stringify(intent) (the mock parses it as an AppIntent)
 * and validation uses DataSchemaSchema with repairStage stage "schema".
 */
export async function runSchemaStage(
  intent: AppIntent,
  gw: Gateway,
  logger: RepairLogger,
  opts: StageOpts = {},
): Promise<SchemaStageResult> {
  const stage = "schema" as const;
  const route = ROUTING[stage];
  const refs = [route.primary, route.escalation];
  const start = Date.now();

  const base = schemaPrompt(intent);
  let correction: ValidationError[] = [];
  let best: { value: DataSchema; provider: string; model: string; attempt: number } | undefined;

  // Accumulate cost across EVERY attempt (escalation re-prompts are billed too).
  let totalUsd = 0;
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let lastProvider = "";
  let lastModel = "";

  const stageCost = (provider: string, model: string): CostRecord & { usd: number } => ({
    stage,
    provider,
    model,
    promptTokens: totalPromptTokens,
    completionTokens: totalCompletionTokens,
    usd: totalUsd,
  });

  for (let attempt = 0; attempt <= route.maxRepairAttempts; attempt++) {
    const ref = refs[Math.min(attempt, refs.length - 1)]!;

    let user = base.user;
    if (correction.length > 0) {
      const corr = fieldCorrectionPrompt(
        stage,
        correction.map((e) => ({ code: e.code, path: e.path, message: e.message })),
      );
      user = `${base.user}\n\n${corr.user}`;
    }

    const { result, cost: c } = await gw.run(ref, {
      system: base.system,
      user,
      stage,
      model: ref.model,
      fault: attempt === 0 ? opts.fault : "none",
    });
    totalUsd += c.usd;
    totalPromptTokens += c.promptTokens;
    totalCompletionTokens += c.completionTokens;
    lastProvider = c.provider;
    lastModel = c.model;

    const outcome = repairStage({
      stage,
      raw: result.text,
      registry: getRegistry(),
      logger,
    });

    const parsed = DataSchemaSchema.safeParse(outcome.value);
    if (outcome.outcome === "repaired" && parsed.success) {
      return {
        schema: parsed.data,
        cost: stageCost(c.provider, c.model),
        latencyMs: Date.now() - start,
        retries: attempt,
      };
    }

    if (parsed.success) {
      best = { value: parsed.data, provider: c.provider, model: c.model, attempt };
    }
    correction = outcome.remainingErrors ?? [];
  }

  if (best !== undefined) {
    const guaranteed = ensureTenantIds(best.value);
    return {
      schema: guaranteed,
      cost: stageCost(best.provider, best.model),
      latencyMs: Date.now() - start,
      retries: best.attempt,
    };
  }

  throw new Error(`schema stage failed after escalation (provider=${lastProvider} model=${lastModel})`);
}

/**
 * Fallback-only hard guarantee: every entity must carry a tenantId field.
 * Applied solely on the exhausted-loop (best) return path so the normal
 * validated path is unchanged. Uses the deterministic field repair, then
 * re-parses; if the re-parse fails for any reason, the input is returned as-is.
 */
function ensureTenantIds(schema: DataSchema): DataSchema {
  let current: unknown = schema;
  for (const entity of schema) {
    const hasTenant = entity.fields.some((f) => f.name === "tenantId");
    if (hasTenant) continue;
    const { obj } = fieldRepair(current, "missing_tenant_id", entity.name, {
      entity: entity.name,
    });
    current = obj;
  }
  const reparsed = DataSchemaSchema.safeParse(current);
  return reparsed.success ? reparsed.data : schema;
}
