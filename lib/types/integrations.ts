import { z } from "zod";
import { TRIGGER_EVENTS } from "./appspec";

export const AUTH_TYPES = ["oauth2", "api_key", "webhook_secret", "none"] as const;

export const IntegrationTriggerSchema = z.object({
  event: z.enum(TRIGGER_EVENTS),
  description: z.string(),
});

export const IntegrationActionSchema = z.object({
  id: z.string().min(1),
  description: z.string(),
  inputSchema: z.record(z.string(), z.string()),
  outputSchema: z.record(z.string(), z.string()),
});

export const IntegrationDefSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1),
  authType: z.enum(AUTH_TYPES),
  implemented: z.boolean(),
  triggers: z.array(IntegrationTriggerSchema),
  actions: z.array(IntegrationActionSchema),
});

export type IntegrationAction = z.infer<typeof IntegrationActionSchema>;
export type IntegrationDef = z.infer<typeof IntegrationDefSchema>;
