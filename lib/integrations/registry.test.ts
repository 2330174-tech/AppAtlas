import { describe, it, expect } from "vitest";
import { IntegrationDefSchema } from "@/lib/types/integrations";
import {
  getRegistry,
  getIntegration,
  isValidAction,
  resolveIntegrationId,
} from "@/lib/integrations/registry";

describe("registry", () => {
  it("every entry in getRegistry() passes IntegrationDefSchema", () => {
    const registry = getRegistry();
    for (const entry of registry) {
      const result = IntegrationDefSchema.safeParse(entry);
      expect(result.success, `Entry ${entry.id} failed schema validation`).toBe(
        true
      );
    }
  });

  it("includes all 7 implemented integration ids", () => {
    const ids = getRegistry().map((d) => d.id);
    const expectedImplemented = [
      "slack",
      "whatsapp",
      "gmail",
      "stripe",
      "jira",
      "google_sheets",
      "webhook",
    ] as const;
    for (const id of expectedImplemented) {
      expect(ids, `Missing implemented integration: ${id}`).toContain(id);
      expect(
        getIntegration(id)?.implemented,
        `${id} should be implemented`
      ).toBe(true);
    }
  });

  it("includes all 7 stub integration ids", () => {
    const ids = getRegistry().map((d) => d.id);
    const expectedStubs = [
      "salesforce",
      "hubspot",
      "notion",
      "airtable",
      "twilio_sms",
      "github",
      "zapier",
    ] as const;
    for (const id of expectedStubs) {
      expect(ids, `Missing stub integration: ${id}`).toContain(id);
      expect(
        getIntegration(id)?.implemented,
        `${id} should NOT be implemented`
      ).toBe(false);
    }
  });

  it("isValidAction returns true for a known action", () => {
    expect(isValidAction("slack", "send_message")).toBe(true);
  });

  it("isValidAction returns false for an unknown action", () => {
    expect(isValidAction("slack", "launch_rocket")).toBe(false);
  });

  it("isValidAction returns false for an unknown integration", () => {
    expect(isValidAction("nonexistent", "send_message")).toBe(false);
  });

  it("resolveIntegrationId('email') returns 'gmail'", () => {
    expect(resolveIntegrationId("email")).toBe("gmail");
  });

  it("resolveIntegrationId handles case and whitespace", () => {
    expect(resolveIntegrationId("  EMAIL  ")).toBe("gmail");
    expect(resolveIntegrationId("Slack")).toBe("slack");
    expect(resolveIntegrationId("SHEETS")).toBe("google_sheets");
  });

  it("resolveIntegrationId returns existing registry id directly", () => {
    expect(resolveIntegrationId("google_sheets")).toBe("google_sheets");
    expect(resolveIntegrationId("stripe")).toBe("stripe");
  });

  it("resolveIntegrationId returns undefined for unknown word", () => {
    expect(resolveIntegrationId("fax_machine")).toBeUndefined();
  });

  it("each integration has at least one trigger", () => {
    for (const def of getRegistry()) {
      expect(
        def.triggers.length,
        `${def.id} must have at least one trigger`
      ).toBeGreaterThanOrEqual(1);
    }
  });

  it("each integration has at least one action", () => {
    for (const def of getRegistry()) {
      expect(
        def.actions.length,
        `${def.id} must have at least one action`
      ).toBeGreaterThanOrEqual(1);
    }
  });

  it("slack has exactly 3 actions", () => {
    const slack = getIntegration("slack");
    expect(slack?.actions).toHaveLength(3);
    const actionIds = slack?.actions.map((a) => a.id);
    expect(actionIds).toContain("send_message");
    expect(actionIds).toContain("send_dm");
    expect(actionIds).toContain("post_block");
  });

  it("twilio alias maps to twilio_sms", () => {
    expect(resolveIntegrationId("twilio")).toBe("twilio_sms");
  });
});
