/**
 * Field-level repair: deterministic, network-free insertion of typed defaults
 * for missing fields, and tenantId backfill for schema entities.
 *
 * Always operates on a deep clone so the caller's input is never mutated.
 */

type DefaultKind = "array" | "object" | "string" | "boolean";

/** Lookup keyed by the LAST path segment -> the kind of default to insert. */
const FIELD_DEFAULTS: Record<string, DefaultKind> = {
  // arrays
  features: "array",
  entities: "array",
  integrations_requested: "array",
  assumptions: "array",
  fields: "array",
  relations: "array",
  pages: "array",
  apiEndpoints: "array",
  integrationHooks: "array",
  workflowStubs: "array",
  // objects
  permissions: "object",
  payload: "object",
  authRules: "object",
  // booleans
  nullable: "boolean",
  isRelation: "boolean",
  isPrimary: "boolean",
  isUnique: "boolean",
  authRequired: "boolean",
  rateLimit: "boolean",
  clarification_required: "boolean",
};

function defaultFor(kind: DefaultKind): unknown {
  switch (kind) {
    case "array":
      return [];
    case "object":
      return {};
    case "boolean":
      return false;
    case "string":
      return "";
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

export function fieldRepair(
  obj: unknown,
  code: string,
  path: string,
  hint?: Record<string, unknown>,
): { obj: unknown; changed: boolean } {
  // Non-object (and non-array, since arrays come through for tenantId) inputs
  // are returned untouched, except arrays which are valid DataSchema carriers.
  if (!isPlainObject(obj) && !Array.isArray(obj)) {
    return { obj, changed: false };
  }

  const clone = structuredClone(obj);

  if (code === "missing_tenant_id") {
    return repairTenantId(clone, hint);
  }

  if (code === "missing_field" || code === "schema") {
    return repairMissingField(clone, path);
  }

  return { obj: clone, changed: false };
}

function repairTenantId(
  clone: unknown,
  hint?: Record<string, unknown>,
): { obj: unknown; changed: boolean } {
  // obj is expected to be a DataSchema (array). If not, no-op.
  if (!Array.isArray(clone)) {
    return { obj: clone, changed: false };
  }
  const entityName = typeof hint?.entity === "string" ? hint.entity : undefined;
  if (entityName === undefined) {
    return { obj: clone, changed: false };
  }

  let changed = false;
  for (const entity of clone) {
    if (!isPlainObject(entity)) continue;
    if (entity.name !== entityName) continue;
    if (!Array.isArray(entity.fields)) continue;

    const hasTenant = entity.fields.some(
      (f) => isPlainObject(f) && f.name === "tenantId",
    );
    if (hasTenant) break;

    entity.fields.push({
      name: "tenantId",
      type: "uuid",
      nullable: false,
      isRelation: false,
      isPrimary: false,
      isUnique: false,
    });
    changed = true;
    break;
  }

  return { obj: clone, changed };
}

/** Parse a dotted path into segments, coercing all-digit segments to numbers. */
function parsePath(path: string): Array<string | number> {
  return path
    .split(".")
    .filter((s) => s.length > 0)
    .map((s) => (/^\d+$/.test(s) ? Number(s) : s));
}

/** Read a child at a string key or numeric index from an object/array parent. */
function getChild(parent: unknown, seg: string | number): unknown {
  if (typeof seg === "number") {
    return Array.isArray(parent) ? parent[seg] : undefined;
  }
  return isPlainObject(parent) ? parent[seg] : undefined;
}

function repairMissingField(
  clone: unknown,
  path: string,
): { obj: unknown; changed: boolean } {
  const segments = parsePath(path);
  if (segments.length === 0) {
    return { obj: clone, changed: false };
  }

  // Walk from the root to the SECOND-TO-LAST segment. If any parent along the
  // way is missing, we cannot safely synthesise it for a typed default -> no-op.
  let parent: unknown = clone;
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i]!;
    const next = getChild(parent, seg);
    if (next === undefined || next === null) {
      return { obj: clone, changed: false };
    }
    parent = next;
  }

  const terminal = segments[segments.length - 1]!;
  const terminalKey = typeof terminal === "string" ? terminal : String(terminal);
  const kind = FIELD_DEFAULTS[terminalKey] ?? "string";

  if (typeof terminal === "number") {
    if (!Array.isArray(parent)) {
      return { obj: clone, changed: false };
    }
    // Only fill an absent (undefined) slot; never overwrite an existing value.
    if (parent[terminal] !== undefined) {
      return { obj: clone, changed: false };
    }
    parent[terminal] = defaultFor(kind);
    return { obj: clone, changed: true };
  }

  if (!isPlainObject(parent)) {
    return { obj: clone, changed: false };
  }
  if (Object.prototype.hasOwnProperty.call(parent, terminal)) {
    return { obj: clone, changed: false };
  }
  parent[terminal] = defaultFor(kind);
  return { obj: clone, changed: true };
}
