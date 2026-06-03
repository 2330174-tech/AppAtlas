import type { StageName } from "@/lib/types/jobs";
import {
  LAYOUTS,
  COMPONENTS,
  HTTP_METHODS,
  TRIGGER_EVENTS,
} from "@/lib/types/appspec";
import { RELATION_TYPES, ON_DELETE } from "@/lib/types/schema";

/**
 * Deterministic shape normalization. Real LLMs frequently emit the right data
 * under slightly different key names (`path` instead of `route`, `type` instead
 * of `layout`) or with enum values just outside the allowed set. Field repair
 * only fills MISSING keys, so it cannot fix a renamed key. This pass remaps the
 * common synonyms and coerces enums BEFORE validation, so the rest of the repair
 * pipeline sees a canonically-shaped object. It never fabricates semantics — it
 * only renames/coerces what the model already produced.
 */

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function asString(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

/** Pick the first present string among candidate keys. */
function pick(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const k of keys) {
    const s = asString(obj[k]);
    if (s !== undefined && s.length > 0) return s;
  }
  return undefined;
}

function toBool(v: unknown, fallback: boolean): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    if (v.toLowerCase() === "true" || v === "Y" || v === "yes") return true;
    if (v.toLowerCase() === "false" || v === "N" || v === "no") return false;
  }
  return fallback;
}

function coerceEnum<T extends string>(
  v: unknown,
  allowed: readonly T[],
  aliases: Record<string, T>,
  fallback: T,
): T {
  const s = asString(v);
  if (s === undefined) return fallback;
  if ((allowed as readonly string[]).includes(s)) return s as T;
  const lower = s.toLowerCase();
  if ((allowed as readonly string[]).includes(lower)) return lower as T;
  return aliases[lower] ?? fallback;
}

const LAYOUT_ALIASES: Record<string, (typeof LAYOUTS)[number]> = {
  table: "list",
  index: "list",
  collection: "list",
  show: "detail",
  view: "detail",
  single: "detail",
  home: "dashboard",
  overview: "dashboard",
  config: "settings",
  preferences: "settings",
};

const COMPONENT_ALIASES: Record<string, (typeof COMPONENTS)[number]> = {
  list: "table",
  datatable: "table",
  grid: "table",
  cards: "card",
  tile: "card",
  graph: "chart",
  input: "form",
  fields: "form",
};

const EVENT_ALIASES: Record<string, (typeof TRIGGER_EVENTS)[number]> = {
  create: "created",
  insert: "created",
  update: "updated",
  edit: "updated",
  delete: "deleted",
  remove: "deleted",
  status_change: "status_changed",
  statuschanged: "status_changed",
};

const RELATION_ALIASES: Record<string, (typeof RELATION_TYPES)[number]> = {
  has_many: "hasMany",
  hasmany: "hasMany",
  belongs_to: "belongsTo",
  belongsto: "belongsTo",
  has_one: "hasOne",
  hasone: "hasOne",
};

const ON_DELETE_ALIASES: Record<string, (typeof ON_DELETE)[number]> = {
  setnull: "set_null",
  "set null": "set_null",
  "set-null": "set_null",
  noaction: "no_action",
  "no action": "no_action",
  none: "no_action",
};

function snake(s: string): string {
  return s
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .toLowerCase()
    .replace(/^_+|_+$/g, "");
}

function normalizeComponents(v: unknown): string[] {
  const arr = Array.isArray(v) ? v : [];
  const mapped = arr
    .map((c) => coerceEnumOrNull(c, COMPONENTS, COMPONENT_ALIASES))
    .filter((c): c is (typeof COMPONENTS)[number] => c !== null);
  return mapped.length > 0 ? Array.from(new Set(mapped)) : ["table"];
}

function coerceEnumOrNull<T extends string>(
  v: unknown,
  allowed: readonly T[],
  aliases: Record<string, T>,
): T | null {
  const s = asString(v);
  if (s === undefined) return null;
  if ((allowed as readonly string[]).includes(s)) return s as T;
  const lower = s.toLowerCase();
  if ((allowed as readonly string[]).includes(lower)) return lower as T;
  return aliases[lower] ?? null;
}

function normalizeSchemaShape(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((ent) => {
    if (!isObject(ent)) return ent;
    const name = asString(ent.name) ?? "";
    const tableName = asString(ent.tableName) ?? (name ? snake(name) : ent.tableName);
    const fields = Array.isArray(ent.fields)
      ? ent.fields.map((f) => {
          if (!isObject(f)) return f;
          return {
            ...f,
            name: asString(f.name) ?? f.name,
            type: asString(f.type) ?? "string",
            nullable: toBool(f.nullable, true),
            isRelation: toBool(f.isRelation, false),
            isPrimary: toBool(f.isPrimary, false),
            isUnique: toBool(f.isUnique, false),
          };
        })
      : ent.fields;
    const relations = Array.isArray(ent.relations)
      ? ent.relations.map((r) => {
          if (!isObject(r)) return r;
          return {
            ...r,
            type: coerceEnum(r.type, RELATION_TYPES, RELATION_ALIASES, "belongsTo"),
            target: asString(r.target) ?? r.target,
            foreignKey: asString(r.foreignKey) ?? r.foreignKey,
            onDelete: coerceEnum(r.onDelete, ON_DELETE, ON_DELETE_ALIASES, "cascade"),
          };
        })
      : ent.relations;
    return { ...ent, name, tableName, fields, relations };
  });
}

function normalizeAppSpecShape(value: unknown): unknown {
  if (!isObject(value)) return value;
  const out: Record<string, unknown> = { ...value };

  if (Array.isArray(value.pages)) {
    out.pages = value.pages.map((p) => {
      if (!isObject(p)) return p;
      const entity = asString(p.entity) ?? p.entity;
      const layout = coerceEnum(
        p.layout ?? p.type ?? p.view ?? p.kind,
        LAYOUTS,
        LAYOUT_ALIASES,
        "list",
      );
      const route = pick(p, ["route", "path", "url", "href"]) ?? "/";
      const name =
        pick(p, ["name", "title", "label"]) ??
        (typeof entity === "string" ? `${entity} ${layout}` : "Page");
      return {
        ...p,
        name,
        route,
        layout,
        entity,
        components: normalizeComponents(p.components ?? p.widgets ?? p.elements),
      };
    });
  }

  if (Array.isArray(value.apiEndpoints)) {
    out.apiEndpoints = value.apiEndpoints.map((e) => {
      if (!isObject(e)) return e;
      const entity = asString(e.entity) ?? e.entity;
      const method = coerceEnum(
        e.method ?? e.verb ?? e.httpMethod,
        HTTP_METHODS,
        {},
        "GET",
      );
      const path = pick(e, ["path", "route", "url", "endpoint"]) ?? "/api";
      const handler =
        pick(e, ["handler", "description", "summary", "name"]) ??
        (typeof entity === "string" ? `${method} ${entity}` : method);
      return {
        ...e,
        path,
        method,
        handler,
        entity,
        authRequired: toBool(e.authRequired ?? e.auth ?? e.requiresAuth, true),
        rateLimit: toBool(e.rateLimit ?? e.rateLimited ?? e.throttled, false),
      };
    });
  }

  if (Array.isArray(value.workflowStubs)) {
    out.workflowStubs = value.workflowStubs.map((w) => {
      if (!isObject(w)) return w;
      const trig = isObject(w.trigger) ? w.trigger : {};
      const event = coerceEnum(trig.event, TRIGGER_EVENTS, EVENT_ALIASES, "created");
      const entity = pick(trig, ["entity", "model", "table"]) ?? "";
      const condition = asString(trig.condition);
      const payloadRaw = isObject(w.payload) ? w.payload : {};
      const payload: Record<string, string> = {};
      for (const [k, v] of Object.entries(payloadRaw)) {
        payload[k] = typeof v === "string" ? v : JSON.stringify(v);
      }
      return {
        ...w,
        name: pick(w, ["name", "description", "label"]) ?? "workflow",
        integration: asString(w.integration ?? w.integrationId ?? w.service) ?? w.integration,
        action: asString(w.action ?? w.actionId) ?? w.action,
        trigger: {
          entity,
          event,
          ...(condition !== undefined ? { condition } : {}),
        },
        payload,
      };
    });
  }

  if (isObject(value.authRules)) {
    const ar = value.authRules;
    const permissions = isObject(ar.permissions) ? ar.permissions : {};
    let roles = Array.isArray(ar.roles)
      ? ar.roles.filter((r): r is string => typeof r === "string")
      : [];
    if (roles.length === 0) {
      // Derive roles from the permission matrix keys if the model omitted them.
      const derived = new Set<string>();
      for (const perEntity of Object.values(permissions)) {
        if (isObject(perEntity)) {
          for (const role of Object.keys(perEntity)) derived.add(role);
        }
      }
      roles = derived.size > 0 ? Array.from(derived) : ["admin"];
    }
    out.authRules = { ...ar, roles, permissions };
  }

  if (!Array.isArray(out.integrationHooks)) {
    out.integrationHooks = Array.isArray(value.integrationHooks)
      ? value.integrationHooks
      : [];
  }

  return out;
}

/**
 * Normalize a parsed stage output into the canonical shape expected by the Zod
 * schemas. Returns the (possibly) reshaped value plus whether anything changed.
 */
export function normalizeForStage(
  stage: StageName,
  value: unknown,
): { value: unknown; changed: boolean } {
  if (stage === "intent") return { value, changed: false };
  const normalized =
    stage === "schema" ? normalizeSchemaShape(value) : normalizeAppSpecShape(value);
  const changed = JSON.stringify(normalized) !== JSON.stringify(value);
  return { value: normalized, changed };
}
