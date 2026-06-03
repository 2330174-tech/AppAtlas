import { z } from "zod";

export const LAYOUTS = ["list", "detail", "dashboard", "settings"] as const;
export const COMPONENTS = ["table", "form", "chart", "card"] as const;
export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export const TRIGGER_EVENTS = ["created", "updated", "deleted", "status_changed"] as const;
export const PERMISSIONS = ["read", "write", "delete"] as const;

export const PageSchema = z.object({
  name: z.string().min(1),
  route: z.string().min(1),
  layout: z.enum(LAYOUTS),
  entity: z.string().min(1),
  components: z.array(z.enum(COMPONENTS)).min(1),
});

export const ApiEndpointSchema = z.object({
  path: z.string().min(1),
  method: z.enum(HTTP_METHODS),
  handler: z.string().min(1),
  entity: z.string().min(1),
  authRequired: z.boolean(),
  rateLimit: z.boolean(),
});

export const AuthRulesSchema = z.object({
  roles: z.array(z.string().min(1)).min(1),
  permissions: z.record(z.string(), z.record(z.string(), z.array(z.enum(PERMISSIONS)))),
});

export const WorkflowStubSchema = z.object({
  name: z.string().min(1),
  integration: z.string().min(1),
  action: z.string().min(1),
  trigger: z.object({
    entity: z.string().min(1),
    event: z.enum(TRIGGER_EVENTS),
    condition: z.string().optional(),
  }),
  payload: z.record(z.string(), z.string()),
});

export const AppSpecSchema = z.object({
  pages: z.array(PageSchema),
  apiEndpoints: z.array(ApiEndpointSchema),
  authRules: AuthRulesSchema,
  integrationHooks: z.array(z.string()),
  workflowStubs: z.array(WorkflowStubSchema),
});

export type Page = z.infer<typeof PageSchema>;
export type ApiEndpoint = z.infer<typeof ApiEndpointSchema>;
export type AuthRules = z.infer<typeof AuthRulesSchema>;
export type WorkflowStub = z.infer<typeof WorkflowStubSchema>;
export type AppSpec = z.infer<typeof AppSpecSchema>;
