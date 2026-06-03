import type { DataSchema } from "@/lib/types/schema";
import type { WorkflowStub } from "@/lib/types/appspec";
import { TRIGGER_EVENTS } from "@/lib/types/appspec";
import {
  resolveIntegrationId,
  getIntegration,
} from "@/lib/integrations/registry";

/**
 * Words that hint at a status-change scenario, mapped to the status value they
 * imply. Found near an integration mention they switch the trigger event to
 * status_changed and seed a readable condition (e.g. "closes" -> status === 'closed').
 */
const STATUS_CHANGE_HINTS: Record<string, string> = {
  close: "closed",
  closed: "closed",
  approve: "approved",
  approved: "approved",
  reject: "rejected",
  rejected: "rejected",
  overdue: "overdue",
  complete: "completed",
  completed: "completed",
  ship: "shipped",
  shipped: "shipped",
  paid: "paid",
  cancel: "cancelled",
  cancelled: "cancelled",
  resolve: "resolved",
  resolved: "resolved",
};

type TriggerEvent = (typeof TRIGGER_EVENTS)[number];

/** A field that represents a mutable lifecycle state (status / state / stage / phase). */
function hasStatusLikeField(fields: { name: string }[]): boolean {
  return fields.some((f) => {
    const n = f.name.toLowerCase();
    return (
      n.includes("status") || n.includes("state") || n === "stage" || n === "phase"
    );
  });
}

/** True if the entity name (singular or naive plural) is mentioned in the prompt. */
function entityMentioned(promptLower: string, name: string): boolean {
  const n = name.toLowerCase();
  return promptLower.includes(n) || promptLower.includes(`${n}s`);
}

/**
 * Build a human-readable stub name.
 */
function stubName(
  displayName: string,
  entityName: string,
  event: TriggerEvent
): string {
  const eventLabel =
    event === "status_changed" ? "status changed" : event.replace("_", " ");
  return `Notify via ${displayName} when ${entityName} is ${eventLabel}`;
}

/**
 * For each requested integration word, resolve it, pick the best trigger entity
 * and event from the schema + prompt, then emit one WorkflowStub.
 */
export function buildWorkflowStubs(
  requested: string[],
  schema: DataSchema,
  prompt: string
): WorkflowStub[] {
  if (schema.length === 0) return [];

  const promptLower = prompt.toLowerCase();
  const promptTokens = promptLower.split(/[^a-z0-9]+/).filter(Boolean);

  // Detect a status-change cue anywhere in the prompt (handles conjugations:
  // "closes"/"closed" both match the "close"/"closed" stems). Remember WHERE the
  // cue is so we can prefer the entity mentioned closest to it ("a deal closes"
  // -> Deal, not some other entity that merely also has a status field).
  let statusHintValue: string | undefined;
  let statusHintIdx = -1;
  for (let i = 0; i < promptTokens.length && statusHintValue === undefined; i++) {
    const tok = promptTokens[i];
    if (tok === undefined) continue;
    for (const stem of Object.keys(STATUS_CHANGE_HINTS)) {
      if (tok === stem || tok.startsWith(stem)) {
        statusHintValue = STATUS_CHANGE_HINTS[stem];
        statusHintIdx = i;
        break;
      }
    }
  }

  /** Nearest token distance from an entity's name mention to a reference index. */
  function proximityBonus(entityName: string, refIdx: number): number {
    if (refIdx < 0) return 0;
    const n = entityName.toLowerCase();
    let best = Infinity;
    for (let i = 0; i < promptTokens.length; i++) {
      const tok = promptTokens[i];
      if (tok === n || tok === `${n}s`) {
        best = Math.min(best, Math.abs(i - refIdx));
      }
    }
    return best === Infinity ? 0 : 1 / (1 + best);
  }

  const stubs: WorkflowStub[] = [];

  for (const word of requested) {
    const integrationId = resolveIntegrationId(word);
    if (integrationId === undefined) continue;

    const def = getIntegration(integrationId);
    if (def === undefined) continue;

    // ── Pick trigger entity (scored) ─────────────────────────────────────────
    // The notification subject is usually the entity that (a) is named in the
    // prompt and (b) carries the lifecycle state being referenced. Score every
    // entity and take the best; fall back to the first entity.
    const fallbackEntity = schema[0];
    if (fallbackEntity === undefined) continue;

    const integrationIdx = promptTokens.indexOf(word.toLowerCase().trim());
    const refIdx = statusHintIdx >= 0 ? statusHintIdx : integrationIdx;

    let chosenEntity = fallbackEntity;
    let bestScore = -Infinity;
    for (const entity of schema) {
      const mentioned = entityMentioned(promptLower, entity.name);
      const statusLike = hasStatusLikeField(entity.fields);
      let score = 0;
      if (mentioned) score += 2;
      // A state-change cue strongly implicates an entity that has a status field.
      if (statusHintValue !== undefined && statusLike) score += 3;
      if (statusLike) score += 1;
      // Fractional tiebreak: when several entities tie (e.g. multiple carry a
      // status field), prefer the one named closest to the cue word in the prompt.
      score += proximityBonus(entity.name, refIdx);
      if (score > bestScore) {
        bestScore = score;
        chosenEntity = entity;
      }
    }

    // ── Pick event ──────────────────────────────────────────────────────────
    // status_changed only when there is a state-change cue AND the chosen entity
    // can actually carry that state; otherwise the safe default is created.
    let event: TriggerEvent = "created";
    let condition: string | undefined;
    if (statusHintValue !== undefined && hasStatusLikeField(chosenEntity.fields)) {
      event = "status_changed";
      condition = `status === '${statusHintValue}'`;
    }

    // ── Pick action ─────────────────────────────────────────────────────────
    const firstAction = def.actions[0];
    if (firstAction === undefined) continue;

    // ── Build payload ───────────────────────────────────────────────────────
    // Map up to the first 2 input keys from the action's inputSchema to
    // entity field values (EntityName.fieldName).
    const inputKeys = Object.keys(firstAction.inputSchema).slice(0, 2);
    const entityFields = chosenEntity.fields;

    const payload: Record<string, string> = {};

    for (let i = 0; i < inputKeys.length; i++) {
      const key = inputKeys[i];
      if (key === undefined) break;
      // Try to find a matching field by name; fall back to positional.
      const matchingField =
        entityFields.find((f) => f.name.toLowerCase() === key.toLowerCase()) ??
        entityFields[i] ??
        entityFields[0];

      if (matchingField !== undefined) {
        payload[key] = `${chosenEntity.name}.${matchingField.name}`;
      }
    }

    // Guarantee at least one payload entry.
    if (Object.keys(payload).length === 0) {
      const fallbackField = entityFields[0];
      const fallbackKey = inputKeys[0] ?? "id";
      if (fallbackField !== undefined) {
        payload[fallbackKey] = `${chosenEntity.name}.${fallbackField.name}`;
      }
    }

    const stub: WorkflowStub = {
      name: stubName(def.displayName, chosenEntity.name, event),
      integration: integrationId,
      action: firstAction.id,
      trigger: {
        entity: chosenEntity.name,
        event,
        ...(condition !== undefined ? { condition } : {}),
      },
      payload,
    };

    stubs.push(stub);
  }

  return stubs;
}
