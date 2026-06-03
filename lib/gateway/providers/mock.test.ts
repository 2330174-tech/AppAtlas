import { describe, it, expect } from "vitest";
import { MockProvider } from "@/lib/gateway/providers/mock";
import { AppIntentSchema } from "@/lib/types/intent";
import { DataSchemaSchema } from "@/lib/types/schema";
import { AppSpecSchema } from "@/lib/types/appspec";
import type { CompletionRequest } from "@/lib/gateway/types";

function req(overrides: Partial<CompletionRequest>): CompletionRequest {
  return {
    system: "You are a generator.",
    user: "A CRM for real estate leads and deals",
    model: "mock",
    ...overrides,
  };
}

describe("MockProvider", () => {
  const p = new MockProvider();

  it("supports only the mock model", () => {
    expect(p.supports("mock")).toBe(true);
    expect(p.supports("gpt-4o")).toBe(false);
  });

  it("returns parseable intent JSON with appType + entities array", async () => {
    const r = await p.complete(req({ stage: "intent" }));
    const obj = JSON.parse(r.text) as Record<string, unknown>;
    expect(typeof obj.appType).toBe("string");
    expect(Array.isArray(obj.entities)).toBe(true);
    expect(AppIntentSchema.safeParse(obj).success).toBe(true);
    expect(r.usage.promptTokens).toBeGreaterThan(0);
  });

  it("malformed fault produces invalid JSON", async () => {
    const r = await p.complete(req({ stage: "intent", fault: "malformed" }));
    expect(() => JSON.parse(r.text)).toThrow();
  });

  it("truncated fault on schema does not end with closing brace", async () => {
    const r = await p.complete(req({ stage: "schema", fault: "truncated" }));
    expect(r.text.trimEnd().endsWith("}")).toBe(false);
  });

  it("mockSchema output entities each include a tenantId field and validates", async () => {
    const intent = await p.complete(req({ stage: "intent" }));
    const r = await p.complete(req({ stage: "schema", user: intent.text }));
    const schema = JSON.parse(r.text) as Array<{ fields: Array<{ name: string }> }>;
    expect(DataSchemaSchema.safeParse(schema).success).toBe(true);
    for (const entity of schema) {
      expect(entity.fields.some((f) => f.name === "tenantId")).toBe(true);
    }
  });

  it("mockAppSpec for integrations [whatsapp] yields a whatsapp workflowStub", async () => {
    const schema = mockSchemaText();
    const r = await p.complete(
      req({
        stage: "appspec",
        user: JSON.stringify({ schema, integrations: ["whatsapp"] }),
      }),
    );
    const spec = JSON.parse(r.text);
    expect(AppSpecSchema.safeParse(spec).success).toBe(true);
    expect(
      spec.workflowStubs.some((w: { integration: string }) => w.integration === "whatsapp"),
    ).toBe(true);
  });
});

import { mockSchema } from "@/lib/gateway/mock-fixtures";
function mockSchemaText() {
  return mockSchema(
    JSON.stringify({
      appName: "X",
      appType: "crm",
      features: [],
      entities: ["Lead", "Deal"],
      integrations_requested: [],
      assumptions: [],
      clarification_required: false,
    }),
  );
}
