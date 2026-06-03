import type { AppIntent } from "@/lib/types/intent";
import { APP_TYPES } from "@/lib/types/intent";
import type { DataSchema } from "@/lib/types/schema";
import type { StageName } from "@/lib/types/jobs";

export interface PromptPair {
  system: string;
  user: string;
}

/**
 * Stage 1 — INTENT.
 * Turns a raw user prompt into a structured AppIntent. The system prompt
 * enumerates the valid appType values, lists the exact JSON keys, and states
 * the disambiguation policy (vague -> assume + document; overscoped -> MVP;
 * conflicting -> pick one primary). The mock provider reads `user` as the raw
 * prompt, so `user` is passed through unchanged.
 */
export function intentPrompt(prompt: string): PromptPair {
  const appTypes = APP_TYPES.join(", ");
  const system = [
    "You are an intent extraction engine for an app-spec generation pipeline.",
    "Given a natural-language description of an app, produce a structured AppIntent.",
    "",
    `The appType MUST be exactly one of: ${appTypes}.`,
    "",
    "The AppIntent JSON has exactly these keys:",
    "- appName (string)",
    `- appType (one of: ${appTypes})`,
    "- features (string[])",
    "- entities (string[])",
    "- integrations_requested (string[])",
    "- assumptions (string[])",
    "- clarification_required (boolean)",
    "- clarification_question (string, optional)",
    "",
    "Policy:",
    "- Vague prompt: still produce a FULL intent and DOCUMENT every assumption in assumptions. Do NOT ask for clarification. Set clarification_required=false.",
    "- Overscoped prompt: reduce to a sensible MVP and record the cut scope in assumptions.",
    "- Conflicting domains: pick ONE primary appType and record the decision in assumptions.",
    "",
    "Respond with ONLY valid JSON, no prose, no markdown fences.",
  ].join("\n");

  return { system, user: prompt };
}

/**
 * Stage 2 — SCHEMA.
 * Turns an AppIntent into a DataSchema (array of entities). The mock provider
 * parses `user` as a JSON AppIntent, so `user` MUST be JSON.stringify(intent).
 */
export function schemaPrompt(intent: AppIntent): PromptPair {
  const system = [
    "You are a data-modeling engine. Given an AppIntent, produce a DataSchema:",
    "a JSON ARRAY of EntitySchema objects only (no wrapper object).",
    "",
    "Use these EXACT field names. Do not rename, add, or omit keys.",
    "Each EntitySchema object: { name, tableName, fields, relations }",
    "- name: string, PascalCase",
    "- tableName: string, snake_case",
    "- fields: array of { name, type, nullable, isRelation, isPrimary, isUnique } (all booleans present)",
    "- relations: array of { type, target, foreignKey, onDelete }",
    "  - type MUST be exactly one of: hasMany | belongsTo | hasOne",
    "  - onDelete MUST be exactly one of: cascade | set_null | restrict | no_action",
    "",
    "Requirements:",
    "- Every entity MUST include a `tenantId` field of type uuid.",
    "- Every entity MUST include an `id` field with isPrimary=true, isUnique=true.",
    "- Relations MUST be bidirectionally consistent: a belongsTo on entity A->B requires a matching hasMany/hasOne on B->A, and vice versa.",
    "",
    "Example of the EXACT shape (one entity):",
    JSON.stringify(
      [
        {
          name: "Lead",
          tableName: "lead",
          fields: [
            { name: "id", type: "uuid", nullable: false, isRelation: false, isPrimary: true, isUnique: true },
            { name: "tenantId", type: "uuid", nullable: false, isRelation: false, isPrimary: false, isUnique: false },
            { name: "agentId", type: "uuid", nullable: true, isRelation: true, isPrimary: false, isUnique: false },
          ],
          relations: [
            { type: "belongsTo", target: "Agent", foreignKey: "agentId", onDelete: "set_null" },
          ],
        },
      ],
      null,
      0,
    ),
    "",
    "Output the JSON array ONLY. No prose, no markdown fences.",
  ].join("\n");

  return { system, user: JSON.stringify(intent) };
}

/**
 * Stage 3 — APPSPEC.
 * Turns a DataSchema + the requested integrations into an AppSpec. The mock
 * provider parses `user` as JSON `{ schema, integrations }`, so `user` MUST be
 * JSON.stringify({ schema, integrations: intent.integrations_requested }).
 */
export function appSpecPrompt(schema: DataSchema, intent: AppIntent): PromptPair {
  const example = {
    pages: [
      { name: "Leads", route: "/leads", layout: "list", entity: "Lead", components: ["table"] },
      { name: "Lead Detail", route: "/leads/:id", layout: "detail", entity: "Lead", components: ["form", "card"] },
    ],
    apiEndpoints: [
      { path: "/api/leads", method: "GET", handler: "List leads", entity: "Lead", authRequired: true, rateLimit: false },
      { path: "/api/leads", method: "POST", handler: "Create lead", entity: "Lead", authRequired: true, rateLimit: false },
    ],
    authRules: {
      roles: ["admin", "agent"],
      permissions: { Lead: { admin: ["read", "write", "delete"], agent: ["read", "write"] } },
    },
    integrationHooks: ["whatsapp"],
    workflowStubs: [
      {
        name: "Notify on deal closed",
        integration: "whatsapp",
        action: "send_template_message",
        trigger: { entity: "Lead", event: "status_changed", condition: "status === 'closed'" },
        payload: { to: "Lead.phone", template: "deal_closed" },
      },
    ],
  };
  const system = [
    "You are an application-spec engine. Given a DataSchema and a list of",
    "requested integrations, produce ONE AppSpec JSON object.",
    "",
    "Use these EXACT field names and enum values. Do NOT rename keys",
    "(e.g. use `route` not `path` for pages, `layout` not `type`, and always include `components`).",
    "",
    "AppSpec object keys: { pages, apiEndpoints, authRules, integrationHooks, workflowStubs }",
    "- pages[]: { name, route, layout, entity, components }",
    "    layout MUST be one of: list | detail | dashboard | settings",
    "    components MUST be a non-empty array of: table | form | chart | card",
    "    entity MUST be one of the entity names from the provided schema",
    "- apiEndpoints[]: { path, method, handler, entity, authRequired, rateLimit }",
    "    method MUST be one of: GET | POST | PUT | PATCH | DELETE",
    "    authRequired and rateLimit are booleans",
    "- authRules: { roles: string[], permissions: { <EntityName>: { <role>: (\"read\"|\"write\"|\"delete\")[] } } }",
    "    every role used in permissions MUST appear in roles",
    "- integrationHooks: string[] of integration ids (e.g. slack, whatsapp, gmail, stripe, jira, google_sheets, webhook)",
    "- workflowStubs[]: { name, integration, action, trigger: { entity, event, condition? }, payload: { <string>: <string> } }",
    "    event MUST be one of: created | updated | deleted | status_changed",
    "",
    "Rules:",
    "- EVERY page MUST have at least one apiEndpoint with the same `entity`.",
    "- Every workflowStub.trigger.entity MUST be an entity from the schema.",
    "- workflowStubs reference integration ids from the requested integrations.",
    "",
    "Example of the EXACT shape:",
    JSON.stringify(example, null, 0),
    "",
    "Output the AppSpec JSON object ONLY. No prose, no markdown fences.",
  ].join("\n");

  return {
    system,
    user: JSON.stringify({ schema, integrations: intent.integrations_requested }),
  };
}

/**
 * Narrow correction re-prompt. Used after a stage's repair escalated: the
 * caller appends this user text to the original user message so the retry is
 * targeted at the specific validation failures, not a blind retry.
 */
export function fieldCorrectionPrompt(
  stage: StageName,
  errors: { code: string; path: string; message: string }[],
): PromptPair {
  const system =
    "You returned output that failed validation. Fix ONLY the listed problems " +
    "and return the full corrected JSON, nothing else.";

  const user =
    errors.length === 0
      ? "Re-check the output and return valid JSON only."
      : errors.map((e) => `- ${e.path}: ${e.message}`).join("\n");

  return { system, user };
}
