import { describe, it, expect } from "vitest";
import { AppIntentSchema, APP_TYPES } from "@/lib/types/intent";

describe("AppIntentSchema", () => {
  const validIntent = {
    appName: "MyCRM",
    appType: "crm",
    features: ["contacts", "deals"],
    entities: ["Contact", "Deal"],
    integrations_requested: ["slack"],
    assumptions: ["multi-tenant"],
    clarification_required: false,
  };

  it("parses a valid intent", () => {
    const result = AppIntentSchema.safeParse(validIntent);
    expect(result.success).toBe(true);
  });

  it("rejects an unknown appType", () => {
    const result = AppIntentSchema.safeParse({
      ...validIntent,
      appType: "unknown_type",
    });
    expect(result.success).toBe(false);
  });

  it("APP_TYPES has length 8 and contains 'custom'", () => {
    expect(APP_TYPES).toHaveLength(8);
    expect(APP_TYPES).toContain("custom");
  });

  it("defaults clarification_required to false when omitted", () => {
    const { clarification_required: _, ...withoutFlag } = validIntent;
    const result = AppIntentSchema.safeParse(withoutFlag);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.clarification_required).toBe(false);
    }
  });

  it("accepts optional clarification_question when present", () => {
    const result = AppIntentSchema.safeParse({
      ...validIntent,
      clarification_required: true,
      clarification_question: "Which CRM features are required?",
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty appName", () => {
    const result = AppIntentSchema.safeParse({ ...validIntent, appName: "" });
    expect(result.success).toBe(false);
  });
});
