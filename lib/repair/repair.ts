import type { StageName } from "@/lib/types/jobs";
import type { DataSchema } from "@/lib/types/schema";
import type { IntegrationDef } from "@/lib/types/integrations";
import { getRegistry } from "@/lib/integrations/registry";
import {
  validateIntent,
  validateSchema,
  validateAppSpec,
} from "@/lib/validation";
import type {
  ValidationError,
  ValidationResult,
} from "@/lib/validation/errors";
import { RepairLogger } from "./log";
import { structuralRepair } from "./structural";
import { fieldRepair } from "./field";
import { consistencyRepair, consistencyRepairSchema } from "./consistency";
import { normalizeForStage } from "./normalize";

export interface RepairInput {
  stage: StageName;
  /** Raw LLM text OR an already-parsed object. */
  raw: string | unknown;
  /** Required for appspec consistency. */
  schema?: DataSchema;
  /** Defaults to getRegistry(). */
  registry?: IntegrationDef[];
  logger: RepairLogger;
}

export interface RepairOutcome {
  outcome: "repaired" | "escalated" | "failed";
  value: unknown;
  remainingErrors?: ValidationError[];
}

/** Codes that field repair can act on (schema-level missing values). */
const FIELD_CODES = new Set(["missing_tenant_id", "missing_field", "schema"]);

/** Codes (schema stage) that consistency-schema repair addresses. */
const SCHEMA_CONSISTENCY_CODES = new Set([
  "relation_unresolved",
  "relation_asymmetric",
]);

/** Codes (appspec stage) that cross-layer consistency repair addresses. */
const APPSPEC_CONSISTENCY_CODES = new Set([
  "page_without_api",
  "page_entity_unresolved",
  "workflow_entity_unresolved",
  "hook_unregistered_integration",
  "workflow_invalid_action",
  "auth_unknown_role",
]);

/** Short, log-friendly summary of the first error (or truncated raw). */
function summarizeErrors(errors: ValidationError[], fallback: string): string {
  const first = errors[0];
  if (first === undefined) return truncate(fallback);
  return truncate(JSON.stringify({ code: first.code, path: first.path }));
}

function truncate(s: string, max = 200): string {
  return s.length > max ? `${s.slice(0, max)}...` : s;
}

function validateFor(
  stage: StageName,
  value: unknown,
  schema: DataSchema,
  registry: IntegrationDef[],
): ValidationResult {
  switch (stage) {
    case "intent":
      return validateIntent(value);
    case "schema":
      return validateSchema(value);
    case "appspec":
      return validateAppSpec(value, schema, registry);
  }
}

/**
 * The repair orchestrator. Never throws. Logs every attempt so the pipeline
 * can prove fixes were targeted, not blind retries.
 *
 * Flow:
 *  1. STRUCTURAL — only when `raw` is a string. Direct JSON.parse; only when that
 *     FAILS do we fall back to structuralRepair. A `structural` entry is logged
 *     ONLY when salvage actually ran (repaired or, on null recovery, failed). A
 *     clean direct parse logs nothing — there was nothing to repair.
 *  2. Validate via the stage's validator. Clean => repaired, no log entry.
 *  3. TARGETED FIXES by error code:
 *       - FIELD (missing_tenant_id / missing_field / schema with path)
 *       - CONSISTENCY (schema stage relation_*; appspec stage cross-layer codes)
 *     Every invocation for matching codes logs exactly one entry: `repaired` when
 *     it changed the value, `failed` when it was attempted but changed nothing.
 *  4. Re-validate. Valid => repaired.
 *  5. ESCALATION — still invalid => log `escalation`, return escalated +
 *     remainingErrors. The caller re-prompts / bumps model tier. No blind retry.
 */
export function repairStage(input: RepairInput): RepairOutcome {
  const { stage, raw, logger } = input;
  const schema = input.schema ?? [];
  const registry = input.registry ?? getRegistry();

  let value: unknown = raw;

  // ── 1. STRUCTURAL ─────────────────────────────────────────────────────────
  if (typeof raw === "string") {
    // Track whether structuralRepair() actually ran. A direct JSON.parse that
    // succeeds means nothing was malformed, so no structural recovery occurred
    // and we must NOT log a (misleading) structural entry for it.
    let salvaged = false;
    let recovered: unknown | null = null;
    try {
      recovered = JSON.parse(raw) as unknown;
    } catch {
      salvaged = true;
      recovered = structuralRepair(raw).recovered;
    }

    if (recovered === null || typeof recovered !== "object") {
      logger.record({
        stage,
        strategy: "structural",
        errorInput: truncate(raw),
        outcome: "failed",
        detail: "could not recover a JSON object from raw text",
      });
      return { outcome: "failed", value: null };
    }

    value = recovered;
    if (salvaged) {
      // structuralRepair genuinely salvaged malformed text.
      logger.record({
        stage,
        strategy: "structural",
        errorInput: truncate(raw),
        outcome: "repaired",
        detail: "recovered JSON from raw text",
      });
    }
  }

  // ── 1.5 NORMALIZE SHAPE ──────────────────────────────────────────────────────
  // Remap common key synonyms (path->route, type->layout, ...) and coerce enums
  // BEFORE validation. Field repair only fills MISSING keys, so it cannot fix a
  // value the model placed under the wrong key name. Logged as a field-strategy
  // attempt only when it actually reshaped something.
  const normalized = normalizeForStage(stage, value);
  if (normalized.changed) {
    value = normalized.value;
    logger.record({
      stage,
      strategy: "field",
      errorInput: "shape-normalization",
      outcome: "repaired",
      detail: "normalized output shape (key aliases / enum coercion)",
    });
  }

  // ── 2. VALIDATE ─────────────────────────────────────────────────────────────
  let result = validateFor(stage, value, schema, registry);
  if (result.valid) {
    // Clean from the start (no structural step): do not add a misleading entry.
    return { outcome: "repaired", value };
  }

  // ── 3. TARGETED FIXES ────────────────────────────────────────────────────────
  // 3a. Field repairs — one per missing-field error.
  const fieldErrors = result.errors.filter((e) => FIELD_CODES.has(e.code));
  for (const err of fieldErrors) {
    const before = value;
    const repaired = fieldRepair(value, err.code, err.path, err.hint);
    if (repaired.changed) {
      value = repaired.obj;
      logger.record({
        stage,
        strategy: "field",
        errorInput: summarizeErrors([err], err.path),
        outcome: "repaired",
        detail: `field default applied for "${err.path}"`,
      });
    } else {
      value = before;
      // Strategy was invoked for a matching error but produced no change —
      // the audit trail must still show the attempt.
      logger.record({
        stage,
        strategy: "field",
        errorInput: summarizeErrors([err], err.path),
        outcome: "failed",
        detail: `field repair attempted, no applicable default for "${err.path}"`,
      });
    }
  }

  // 3b. Consistency repair — single pass appropriate to the stage.
  const relevantConsistencyCodes =
    stage === "schema" ? SCHEMA_CONSISTENCY_CODES : APPSPEC_CONSISTENCY_CODES;
  const consistencyErrors = result.errors.filter((e) =>
    relevantConsistencyCodes.has(e.code),
  );

  if (consistencyErrors.length > 0) {
    if (stage === "schema") {
      const repaired = consistencyRepairSchema(value);
      if (repaired.changed) {
        value = repaired.schema;
        logger.record({
          stage,
          strategy: "consistency",
          errorInput: summarizeErrors(consistencyErrors, "relation_*"),
          outcome: "repaired",
          detail: "schema relation reciprocity / dangling targets reconciled",
        });
      } else {
        // Invoked for matching codes but no deterministic fix applied.
        logger.record({
          stage,
          strategy: "consistency",
          errorInput: summarizeErrors(consistencyErrors, "relation_*"),
          outcome: "failed",
          detail: "consistency repair attempted, no deterministic fix applied",
        });
      }
    } else if (stage === "appspec") {
      const repaired = consistencyRepair(value, schema, registry);
      if (repaired.changed) {
        value = repaired.spec;
        logger.record({
          stage,
          strategy: "consistency",
          errorInput: summarizeErrors(consistencyErrors, "cross-layer"),
          outcome: "repaired",
          detail: "appspec cross-layer references reconciled",
        });
      } else {
        // Invoked for matching codes but no deterministic fix applied.
        logger.record({
          stage,
          strategy: "consistency",
          errorInput: summarizeErrors(consistencyErrors, "cross-layer"),
          outcome: "failed",
          detail: "consistency repair attempted, no deterministic fix applied",
        });
      }
    }
  }

  // ── 4. RE-VALIDATE ───────────────────────────────────────────────────────────
  result = validateFor(stage, value, schema, registry);
  if (result.valid) {
    return { outcome: "repaired", value };
  }

  // ── 5. ESCALATION (never a blind retry) ──────────────────────────────────────
  logger.record({
    stage,
    strategy: "escalation",
    errorInput: summarizeErrors(result.errors, "unresolved"),
    outcome: "escalated",
    detail: `${result.errors.length} error(s) remain after targeted repair`,
  });

  return {
    outcome: "escalated",
    value,
    remainingErrors: result.errors,
  };
}

// Re-export for convenience.
export { RepairLogger };
