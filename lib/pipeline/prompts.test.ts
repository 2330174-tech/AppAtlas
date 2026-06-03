import { describe, it, expect } from "vitest";
import { intentPrompt, schemaPrompt, appSpecPrompt, fieldCorrectionPrompt } from "./prompts";
import type { AppIntent } from "@/lib/types/intent";

const sampleIntent: AppIntent = {
  appName: "CrmApp",
  appType: "crm",
  features: ["Manage leads"],
  entities: ["Lead", "Deal"],
  integrations_requested: ["whatsapp"],
  assumptions: ["assumed single tenant"],
  clarification_required: false,
};

describe("intentPrompt", () => {
  it("system enumerates crm and mentions JSON; user passes prompt through", () => {
    const { system, user } = intentPrompt("Build a CRM");
    expect(system).toMatch(/crm/);
    expect(system.toLowerCase()).toContain("json");
    expect(user).toContain("Build a CRM");
  });
});

describe("schemaPrompt", () => {
  it("system requires tenantId; user is the serialized intent", () => {
    const { system, user } = schemaPrompt(sampleIntent);
    expect(system).toMatch(/tenantId/);
    expect(user).toBe(JSON.stringify(sampleIntent));
  });
});

describe("appSpecPrompt", () => {
  it("user serializes { schema, integrations }", () => {
    const { user } = appSpecPrompt([], sampleIntent);
    expect(user).toBe(JSON.stringify({ schema: [], integrations: ["whatsapp"] }));
  });
});

describe("fieldCorrectionPrompt", () => {
  it("lists errors as bullets", () => {
    const { user } = fieldCorrectionPrompt("schema", [
      { code: "missing_tenant_id", path: "Lead", message: "needs tenantId" },
    ]);
    expect(user).toContain("Lead");
    expect(user).toContain("needs tenantId");
  });

  it("falls back when no errors", () => {
    const { user } = fieldCorrectionPrompt("intent", []);
    expect(user).toBe("Re-check the output and return valid JSON only.");
  });
});
