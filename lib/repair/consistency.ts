import {
  DataSchemaSchema,
  type DataSchema,
  type Relation,
} from "@/lib/types/schema";
import { AppSpecSchema, type AppSpec } from "@/lib/types/appspec";
import type { IntegrationDef } from "@/lib/types/integrations";
import { getIntegration, isValidAction } from "@/lib/integrations/registry";

/**
 * Cross-layer consistency repair. Both functions:
 *  - validate structurally first (bail with changed:false if invalid — earlier
 *    structural/field repair must have run);
 *  - operate on a deep clone;
 *  - apply deterministic, network-free fixes.
 */

/**
 * Fix relation asymmetry and dangling targets in a DataSchema.
 *  - belongsTo A->B  =>  ensure B has hasMany/hasOne back to A (add hasMany).
 *  - hasMany/hasOne A->B  =>  ensure B has belongsTo back to A (add belongsTo).
 *  - drop relations whose target does not resolve to any entity.
 */
export function consistencyRepairSchema(schema: unknown): {
  schema: DataSchema | unknown;
  changed: boolean;
} {
  const parsed = DataSchemaSchema.safeParse(schema);
  if (!parsed.success) {
    return { schema, changed: false };
  }

  const clone: DataSchema = structuredClone(parsed.data);
  const entityNames = new Set(clone.map((e) => e.name));
  let changed = false;

  // 1. Drop relations whose target does not resolve.
  for (const entity of clone) {
    const before = entity.relations.length;
    entity.relations = entity.relations.filter((r) =>
      entityNames.has(r.target),
    );
    if (entity.relations.length !== before) {
      changed = true;
    }
  }

  // 2. Ensure reciprocity. Snapshot the current relations so additions made in
  //    this loop don't trigger further additions.
  const snapshot = clone.map((e) => ({
    name: e.name,
    relations: [...e.relations],
  }));

  for (const source of snapshot) {
    for (const relation of source.relations) {
      const target = clone.find((e) => e.name === relation.target);
      if (target === undefined) continue;

      if (relation.type === "belongsTo") {
        const hasBack = target.relations.some(
          (r) =>
            r.target === source.name &&
            (r.type === "hasMany" || r.type === "hasOne"),
        );
        if (!hasBack) {
          const reciprocal: Relation = {
            type: "hasMany",
            target: source.name,
            foreignKey: relation.foreignKey,
            onDelete: "cascade",
          };
          target.relations.push(reciprocal);
          changed = true;
        }
      } else {
        // hasMany | hasOne
        const hasBack = target.relations.some(
          (r) => r.target === source.name && r.type === "belongsTo",
        );
        if (!hasBack) {
          const reciprocal: Relation = {
            type: "belongsTo",
            target: source.name,
            foreignKey: relation.foreignKey,
            onDelete: "cascade",
          };
          target.relations.push(reciprocal);
          changed = true;
        }
      }
    }
  }

  return { schema: clone, changed };
}

/**
 * Reconcile an AppSpec against a (valid) DataSchema and integration registry.
 */
export function consistencyRepair(
  spec: unknown,
  schema: DataSchema,
  registry: IntegrationDef[],
): { spec: AppSpec | unknown; changed: boolean } {
  const parsed = AppSpecSchema.safeParse(spec);
  if (!parsed.success) {
    return { spec, changed: false };
  }

  const clone: AppSpec = structuredClone(parsed.data);
  const entityNames = new Set(schema.map((e) => e.name));
  const tableByName = new Map(schema.map((e) => [e.name, e.tableName]));
  const registryIds = new Set(registry.map((r) => r.id));
  let changed = false;

  // 1. Drop pages whose entity does not resolve.
  {
    const before = clone.pages.length;
    clone.pages = clone.pages.filter((p) => entityNames.has(p.entity));
    if (clone.pages.length !== before) changed = true;
  }

  // 2. Synthesize a List endpoint for any page lacking a matching endpoint.
  for (const page of clone.pages) {
    const hasApi = clone.apiEndpoints.some((ep) => ep.entity === page.entity);
    if (hasApi) continue;
    const tableName = tableByName.get(page.entity) ?? page.entity.toLowerCase();
    clone.apiEndpoints.push({
      path: `/api/${tableName}`,
      method: "GET",
      handler: `List ${page.entity}`,
      entity: page.entity,
      authRequired: true,
      rateLimit: false,
    });
    changed = true;
  }

  // 3. Drop apiEndpoints whose entity does not resolve.
  {
    const before = clone.apiEndpoints.length;
    clone.apiEndpoints = clone.apiEndpoints.filter((ep) =>
      entityNames.has(ep.entity),
    );
    if (clone.apiEndpoints.length !== before) changed = true;
  }

  // 4. Filter integrationHooks to registered ids.
  {
    const before = clone.integrationHooks.length;
    clone.integrationHooks = clone.integrationHooks.filter((id) =>
      registryIds.has(id),
    );
    if (clone.integrationHooks.length !== before) changed = true;
  }

  // 5. workflowStubs: drop unregistered integrations; repoint invalid actions
  //    and unresolved trigger entities.
  {
    const firstEntity = schema.length > 0 ? schema[0]?.name : undefined;
    const repaired: AppSpec["workflowStubs"] = [];
    for (const stub of clone.workflowStubs) {
      if (!registryIds.has(stub.integration)) {
        changed = true;
        continue; // drop stub with unregistered integration
      }

      // Repoint invalid action to the integration's first action id.
      if (!isValidAction(stub.integration, stub.action)) {
        const def = getIntegration(stub.integration);
        const firstAction = def?.actions[0]?.id;
        if (firstAction !== undefined) {
          stub.action = firstAction;
          changed = true;
        }
      }

      // Repoint unresolved trigger entity to the first schema entity, or drop.
      if (!entityNames.has(stub.trigger.entity)) {
        if (firstEntity !== undefined) {
          stub.trigger.entity = firstEntity;
          changed = true;
        } else {
          changed = true;
          continue; // schema empty -> drop the stub
        }
      }

      repaired.push(stub);
    }
    if (repaired.length !== clone.workflowStubs.length) changed = true;
    clone.workflowStubs = repaired;
  }

  // 6. Ensure every remaining workflowStub.integration is in integrationHooks.
  for (const stub of clone.workflowStubs) {
    if (!clone.integrationHooks.includes(stub.integration)) {
      clone.integrationHooks.push(stub.integration);
      changed = true;
    }
  }

  // 7. Drop permission roles not declared in authRules.roles.
  {
    const roles = new Set(clone.authRules.roles);
    for (const [entity, rolePerms] of Object.entries(
      clone.authRules.permissions,
    )) {
      for (const role of Object.keys(rolePerms)) {
        if (!roles.has(role)) {
          delete rolePerms[role];
          changed = true;
        }
      }
      clone.authRules.permissions[entity] = rolePerms;
    }
  }

  return { spec: clone, changed };
}
