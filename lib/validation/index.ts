import { ZodError } from "zod";
import { AppIntentSchema } from "@/lib/types/intent";
import { DataSchemaSchema, type DataSchema, type Relation } from "@/lib/types/schema";
import { AppSpecSchema, type AppSpec } from "@/lib/types/appspec";
import type { IntegrationDef } from "@/lib/types/integrations";
import { isValidAction } from "@/lib/integrations/registry";
import {
  ok,
  fail,
  type ValidationError,
  type ValidationResult,
} from "./errors";

/** Map a ZodError's issues to our "schema" ValidationErrors. */
function zodIssuesToErrors(error: ZodError): ValidationError[] {
  return error.issues.map((issue) => ({
    code: "schema" as const,
    path: issue.path.join("."),
    message: issue.message,
  }));
}

/** Fallback error for an unexpected internal failure. Validators never throw. */
function internalError(scope: string, err: unknown): ValidationResult {
  const message = err instanceof Error ? err.message : String(err);
  return fail([
    {
      code: "schema",
      path: scope,
      message: `internal validation error: ${message}`,
    },
  ]);
}

/**
 * Validate a raw AppIntent. Returns schema errors on failure, ok() on success.
 */
export function validateIntent(raw: unknown): ValidationResult {
  try {
    const parsed = AppIntentSchema.safeParse(raw);
    if (!parsed.success) {
      return fail(zodIssuesToErrors(parsed.error));
    }
    return ok();
  } catch (err) {
    return internalError("validateIntent", err);
  }
}

/**
 * Validate a raw DataSchema: first structurally (Zod), then semantically.
 */
export function validateSchema(raw: unknown): ValidationResult {
  try {
    const parsed = DataSchemaSchema.safeParse(raw);
    if (!parsed.success) {
      return fail(zodIssuesToErrors(parsed.error));
    }

    const schema: DataSchema = parsed.data;
    const errors: ValidationError[] = [];
    const entityNames = new Set(schema.map((e) => e.name));

    for (const entity of schema) {
      // 1. tenantId field required
      const hasTenantId = entity.fields.some((f) => f.name === "tenantId");
      if (!hasTenantId) {
        errors.push({
          code: "missing_tenant_id",
          path: entity.name,
          message: `Entity "${entity.name}" is missing a "tenantId" field`,
          hint: { entity: entity.name },
        });
      }

      for (const relation of entity.relations) {
        // 2. relation target must resolve
        if (!entityNames.has(relation.target)) {
          errors.push({
            code: "relation_unresolved",
            path: `${entity.name}.relations`,
            message: `Relation on "${entity.name}" targets unknown entity "${relation.target}"`,
            hint: { entity: entity.name, target: relation.target },
          });
          continue; // only check reciprocity when target resolves
        }

        // 3. bidirectional consistency
        const target = schema.find((e) => e.name === relation.target);
        if (target === undefined) continue; // defensive; target resolved above

        const reciprocalCheck = expectedReciprocal(relation.type);
        const hasReciprocal = target.relations.some(
          (r) =>
            r.target === entity.name && reciprocalCheck.expected.includes(r.type),
        );
        if (!hasReciprocal) {
          errors.push({
            code: "relation_asymmetric",
            path: `${entity.name}.relations`,
            message: `Relation "${relation.type}" on "${entity.name}" -> "${relation.target}" has no reciprocal ${reciprocalCheck.label} relation back to "${entity.name}"`,
            hint: {
              from: entity.name,
              to: relation.target,
              expected: reciprocalCheck.expected,
            },
          });
        }
      }
    }

    return fail(errors);
  } catch (err) {
    return internalError("validateSchema", err);
  }
}

/** Given a relation type, the reciprocal relation type(s) expected on the target. */
function expectedReciprocal(type: Relation["type"]): {
  expected: Relation["type"][];
  label: string;
} {
  if (type === "belongsTo") {
    return { expected: ["hasMany", "hasOne"], label: "hasMany/hasOne" };
  }
  // hasMany or hasOne
  return { expected: ["belongsTo"], label: "belongsTo" };
}

/**
 * Validate a raw AppSpec against an (already-valid) DataSchema and registry.
 */
export function validateAppSpec(
  raw: unknown,
  schema: DataSchema,
  registry: IntegrationDef[],
): ValidationResult {
  try {
    const parsed = AppSpecSchema.safeParse(raw);
    if (!parsed.success) {
      return fail(zodIssuesToErrors(parsed.error));
    }

    const spec: AppSpec = parsed.data;
    const errors: ValidationError[] = [];
    const entityNames = new Set(schema.map((e) => e.name));
    const validEntities = [...entityNames];
    const registryIds = new Set(registry.map((r) => r.id));

    // 1 & 2. pages: entity resolves + has a matching API endpoint
    for (const [i, page] of spec.pages.entries()) {
      if (!entityNames.has(page.entity)) {
        errors.push({
          code: "page_entity_unresolved",
          path: `pages[${i}]`,
          message: `Page "${page.name}" references unknown entity "${page.entity}"`,
          hint: { entity: page.entity, valid: validEntities },
        });
      }

      const hasApi = spec.apiEndpoints.some((ep) => ep.entity === page.entity);
      if (!hasApi) {
        errors.push({
          code: "page_without_api",
          path: `pages[${i}]`,
          message: `Page "${page.name}" (entity "${page.entity}") has no matching API endpoint`,
          hint: { entity: page.entity },
        });
      }
    }

    // 3. apiEndpoint entity resolves
    for (const [i, endpoint] of spec.apiEndpoints.entries()) {
      if (!entityNames.has(endpoint.entity)) {
        errors.push({
          code: "page_entity_unresolved",
          path: `apiEndpoints[${i}]`,
          message: `API endpoint "${endpoint.path}" references unknown entity "${endpoint.entity}"`,
          hint: { entity: endpoint.entity, valid: validEntities },
        });
      }
    }

    // 4 & 7. workflow stubs: entity resolves, integration registered, action valid
    for (const [i, stub] of spec.workflowStubs.entries()) {
      if (!entityNames.has(stub.trigger.entity)) {
        errors.push({
          code: "workflow_entity_unresolved",
          path: `workflowStubs[${i}]`,
          message: `Workflow "${stub.name}" triggers on unknown entity "${stub.trigger.entity}"`,
          hint: { entity: stub.trigger.entity },
        });
      }

      if (!registryIds.has(stub.integration)) {
        errors.push({
          code: "hook_unregistered_integration",
          path: `workflowStubs[${i}]`,
          message: `Workflow "${stub.name}" uses unregistered integration "${stub.integration}"`,
          hint: { integration: stub.integration },
        });
      } else if (!isValidAction(stub.integration, stub.action)) {
        errors.push({
          code: "workflow_invalid_action",
          path: `workflowStubs[${i}]`,
          message: `Workflow "${stub.name}" uses invalid action "${stub.action}" for integration "${stub.integration}"`,
          hint: { integration: stub.integration, action: stub.action },
        });
      }
    }

    // 5. auth roles: every permission role must be a known role
    const roles = new Set(spec.authRules.roles);
    for (const [entity, rolePerms] of Object.entries(spec.authRules.permissions)) {
      for (const role of Object.keys(rolePerms)) {
        if (!roles.has(role)) {
          errors.push({
            code: "auth_unknown_role",
            path: `authRules.permissions.${entity}`,
            message: `Permission for entity "${entity}" references unknown role "${role}"`,
            hint: { role, roles: spec.authRules.roles },
          });
        }
      }
    }

    // 6. integration hooks must be registered
    for (const [i, id] of spec.integrationHooks.entries()) {
      if (!registryIds.has(id)) {
        errors.push({
          code: "hook_unregistered_integration",
          path: `integrationHooks[${i}]`,
          message: `Integration hook "${id}" is not a registered integration`,
          hint: { integration: id },
        });
      }
    }

    return fail(errors);
  } catch (err) {
    return internalError("validateAppSpec", err);
  }
}
