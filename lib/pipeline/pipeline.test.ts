process.env.USE_MOCK_PROVIDER = "true";

import { describe, it, expect } from "vitest";
import { JobStore } from "@/lib/jobs/store";
import { runPipeline } from "./pipeline";

describe("runPipeline", () => {
  it("runs all three stages and completes with a whatsapp stub", async () => {
    const store = new JobStore();
    const job = store.create(
      "Build a CRM for real estate. WhatsApp notification when a deal closes.",
    );
    await runPipeline(job.id, store);
    const done = store.get(job.id)!;

    expect(done.status).toBe("complete");
    expect(done.appSpec).toBeDefined();
    expect(done.costs.length).toBe(3);
    expect(done.appSpec?.workflowStubs.some((w) => w.integration === "whatsapp")).toBe(true);
    expect(done.events.at(-1)?.type).toBe("generation_complete");
  });
});
