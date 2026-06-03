import { z } from "zod";

export const APP_TYPES = [
  "crm", "project_management", "ecommerce", "hr_tool",
  "inventory", "content_platform", "analytics", "custom",
] as const;

export const AppIntentSchema = z.object({
  appName: z.string().min(1),
  appType: z.enum(APP_TYPES),
  features: z.array(z.string()),
  entities: z.array(z.string()),
  integrations_requested: z.array(z.string()),
  assumptions: z.array(z.string()),
  clarification_required: z.boolean().default(false),
  clarification_question: z.string().optional(),
});

export type AppIntent = z.infer<typeof AppIntentSchema>;
export type AppType = (typeof APP_TYPES)[number];
