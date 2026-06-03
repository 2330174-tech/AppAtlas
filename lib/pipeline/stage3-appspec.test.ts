process.env.USE_MOCK_PROVIDER = "true";

import { describe, it, expect } from "vitest";
import { buildGateway } from "@/lib/gateway/gateway";
import { RepairLogger } from "@/lib/repair/log";
import { runIntentStage } from "./stage1-intent";
import { runSchemaStage } from "./stage2-schema";
import { runAppSpecStage } from "./stage3-appspec";

describe("runAppSpecStage", () => {
  it("guarantees a whatsapp workflow stub, page<->endpoint parity, and hook union", async () => {
    const gw = buildGateway();
    const logger = new RepairLogger();
    const prompt = "Build a CRM for real estate. WhatsApp notification when a Deal closes.";

    const { intent } = await runIntentStage(prompt, gw, logger);
    expect(intent.integrations_requested).toContain("whatsapp");

    const { schema } = await runSchemaStage(intent, gw, logger);
    const { appSpec } = await runAppSpecStage(schema, intent, prompt, gw, logger);

    expect(appSpec.workflowStubs.some((w) => w.integration === "whatsapp")).toBe(true);
    expect(appSpec.integrationHooks).toContain("whatsapp");

    for (const page of appSpec.pages) {
      const hasApi = appSpec.apiEndpoints.some((ep) => ep.entity === page.entity);
      expect(hasApi).toBe(true);
    }
  });

  it("prefers the deterministic builder stub (Deal/status_changed) over the model's naive stub", async () => {
    const gw = buildGateway();
    const logger = new RepairLogger();
    const prompt =
      "Build a CRM for a real estate agency. Track leads, properties, and deals. WhatsApp notifications when a deal closes.";

    const { intent } = await runIntentStage(prompt, gw, logger);
    expect(intent.integrations_requested).toContain("whatsapp");

    const { schema } = await runSchemaStage(intent, gw, logger);
    const deal = schema.find((e) => e.name === "Deal");
    expect(deal).toBeDefined();
    expect(deal?.fields.some((f) => f.name === "status")).toBe(true);

    const { appSpec } = await runAppSpecStage(schema, intent, prompt, gw, logger);

    const whatsappStubs = appSpec.workflowStubs.filter((w) => w.integration === "whatsapp");
    expect(whatsappStubs.length).toBe(1);
    const stub = whatsappStubs[0];
    expect(stub?.trigger.entity).toBe("Deal");
    expect(stub?.trigger.event).toBe("status_changed");
  });
});
