export type ValidationCode =
  | "schema" | "missing_field" | "missing_tenant_id" | "relation_unresolved"
  | "relation_asymmetric" | "page_without_api" | "page_entity_unresolved"
  | "workflow_entity_unresolved" | "auth_unknown_role"
  | "hook_unregistered_integration" | "workflow_invalid_action" | "hook_invalid";

export interface ValidationError {
  code: ValidationCode;
  path: string;
  message: string;
  /** machine hint used by the repair engine to act deterministically */
  hint?: Record<string, unknown>;
}
export interface ValidationResult { valid: boolean; errors: ValidationError[]; }
export const ok = (): ValidationResult => ({ valid: true, errors: [] });
export const fail = (errors: ValidationError[]): ValidationResult => ({ valid: errors.length === 0, errors });
