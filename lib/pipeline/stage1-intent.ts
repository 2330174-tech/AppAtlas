import type { Gateway } from "@/lib/gateway/gateway";
import { ROUTING } from "@/lib/gateway/routing.config";
import { intentPrompt, fieldCorrectionPrompt } from "./prompts";
import { repairStage } from "@/lib/repair/repair";
import type { RepairLogger } from "@/lib/repair/log";
import { getRegistry } from "@/lib/integrations/registry";
import { AppIntentSchema, type AppIntent } from "@/lib/types/intent";
import type { CostRecord } from "@/lib/types/jobs";
import type { CompletionRequest } from "@/lib/gateway/types";
import type { ValidationError } from "@/lib/validation/errors";

export interface IntentStageResult {
  intent: AppIntent;
  cost: CostRecord & { usd: number };
  latencyMs: number;
  retries: number;
}

export interface StageOpts {
  fault?: CompletionRequest["fault"];
}

/**
 * Stage 1 runner. Calls the gateway, repairs, escalates to the next model tier
 * on failure, and re-prompts with a TARGETED correction listing the remaining
 * validation errors (never a blind retry). Returns the parsed AppIntent, the
 * cost of the WINNING attempt, total latency, and the retry count. As a last
 * resort the pipeline never dead-ends: it returns the best repaired value if it
 * parses, else throws.
 */
export async function runIntentStage(
  prompt: string,
  gw: Gateway,
  logger: RepairLogger,
  opts: StageOpts = {},
): Promise<IntentStageResult> {
  const stage = "intent" as const;
  const route = ROUTING[stage];
  const refs = [route.primary, route.escalation];
  const start = Date.now();

  const base = intentPrompt(prompt);
  let correction: ValidationError[] = [];
  let best: { value: AppIntent; provider: string; model: string; attempt: number } | undefined;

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

    const parsed = AppIntentSchema.safeParse(outcome.value);
    if (outcome.outcome === "repaired" && parsed.success) {
      return {
        intent: parsed.data,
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
    return {
      intent: best.value,
      cost: stageCost(best.provider, best.model),
      latencyMs: Date.now() - start,
      retries: best.attempt,
    };
  }

  throw new Error(`intent stage failed after escalation (provider=${lastProvider} model=${lastModel})`);
}
