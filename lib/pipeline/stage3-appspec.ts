import type { Gateway } from "@/lib/gateway/gateway";
import { ROUTING } from "@/lib/gateway/routing.config";
import { appSpecPrompt, fieldCorrectionPrompt } from "./prompts";
import { repairStage } from "@/lib/repair/repair";
import type { RepairLogger } from "@/lib/repair/log";
import { getRegistry } from "@/lib/integrations/registry";
import { buildWorkflowStubs } from "@/lib/integrations/workflow-stubs";
import { validateAppSpec } from "@/lib/validation";
import type { AppIntent } from "@/lib/types/intent";
import type { DataSchema } from "@/lib/types/schema";
import { AppSpecSchema, type AppSpec } from "@/lib/types/appspec";
import type { CostRecord } from "@/lib/types/jobs";
import type { StageOpts } from "./stage1-intent";
import type { ValidationError } from "@/lib/validation/errors";

export interface AppSpecStageResult {
  appSpec: AppSpec;
  cost: CostRecord & { usd: number };
  latencyMs: number;
  retries: number;
}

/**
 * Stage 3 runner. Produces an AppSpec, then ALWAYS merges deterministic
 * workflow stubs built from the requested integrations (guaranteeing >=1 stub
 * per requested integration) and unions their integration ids into
 * integrationHooks. If the merge somehow breaks validation, one final repair
 * pass runs. The pipeline never dead-ends.
 */
export async function runAppSpecStage(
  schema: DataSchema,
  intent: AppIntent,
  prompt: string,
  gw: Gateway,
  logger: RepairLogger,
  opts: StageOpts = {},
): Promise<AppSpecStageResult> {
  const stage = "appspec" as const;
  const route = ROUTING[stage];
  const refs = [route.primary, route.escalation];
  const registry = getRegistry();
  const start = Date.now();

  const base = appSpecPrompt(schema, intent);
  let correction: ValidationError[] = [];
  let best: { value: AppSpec; provider: string; model: string; attempt: number } | undefined;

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
      schema,
      registry,
      logger,
    });

    const parsed = AppSpecSchema.safeParse(outcome.value);
    if (outcome.outcome === "repaired" && parsed.success) {
      const merged = mergeWorkflowStubs(parsed.data, intent, schema, prompt, registry, logger);
      return {
        appSpec: merged,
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
    const merged = mergeWorkflowStubs(best.value, intent, schema, prompt, registry, logger);
    return {
      appSpec: merged,
      cost: stageCost(best.provider, best.model),
      latencyMs: Date.now() - start,
      retries: best.attempt,
    };
  }

  throw new Error(`appspec stage failed after escalation (provider=${lastProvider} model=${lastModel})`);
}

/**
 * Deterministically guarantee a workflow stub for every requested integration
 * and ensure integrationHooks is the union of all stub integrations. If the
 * merge breaks validation, run one final repair pass.
 */
function mergeWorkflowStubs(
  appSpec: AppSpec,
  intent: AppIntent,
  schema: DataSchema,
  prompt: string,
  registry: ReturnType<typeof getRegistry>,
  logger: RepairLogger,
): AppSpec {
  const built = buildWorkflowStubs(intent.integrations_requested, schema, prompt);

  // The builder is schema-grounded and more accurate than the model's naive
  // stubs. For every integration the builder covers, REPLACE any existing
  // stub(s) with the same integration id. Keep model-produced stubs whose
  // integration was NOT covered by the builder.
  const builtIntegrations = new Set(built.map((s) => s.integration));
  const workflowStubs = appSpec.workflowStubs.filter(
    (w) => !builtIntegrations.has(w.integration),
  );
  for (const stub of built) workflowStubs.push(stub);

  const hooks = new Set<string>(appSpec.integrationHooks);
  for (const stub of workflowStubs) hooks.add(stub.integration);

  const merged: AppSpec = {
    ...appSpec,
    workflowStubs,
    integrationHooks: [...hooks],
  };

  const check = validateAppSpec(merged, schema, registry);
  if (check.valid) return merged;

  const outcome = repairStage({
    stage: "appspec",
    raw: merged,
    schema,
    registry,
    logger,
  });
  const reparsed = AppSpecSchema.safeParse(outcome.value);
  return reparsed.success ? reparsed.data : merged;
}
