process.env.USE_MOCK_PROVIDER = "true";

import { describe, it, expect } from "vitest";
import { buildGateway } from "@/lib/gateway/gateway";
import { RepairLogger } from "@/lib/repair/log";
import { runIntentStage } from "./stage1-intent";

describe("runIntentStage", () => {
  it("documents assumptions for a vague prompt and reports non-negative cost", async () => {
    const gw = buildGateway();
    const res = await runIntentStage("An app.", gw, new RepairLogger());
    expect(res.intent.appType).toBeDefined();
    expect(res.intent.assumptions.length).toBeGreaterThan(0);
    expect(res.cost.usd).toBeGreaterThanOrEqual(0);
  });

  it("recovers via repair when the first attempt is malformed", async () => {
    const gw = buildGateway();
    const res = await runIntentStage("Build a CRM with whatsapp", gw, new RepairLogger(), {
      fault: "malformed",
    });
    expect(res.intent.appType).toBeDefined();
  });
});
