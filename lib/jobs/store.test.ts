import { describe, it, expect } from "vitest";
import { JobStore } from "./store";

describe("JobStore", () => {
  it("creates a running job with three pending stages", () => {
    const store = new JobStore();
    const job = store.create("hi");
    expect(job.status).toBe("running");
    expect(job.stages.map((s) => s.name)).toEqual(["intent", "schema", "appspec"]);
    expect(job.stages.every((s) => s.status === "pending" && s.retryCount === 0)).toBe(true);
    expect(store.get(job.id)).toBe(job);
  });

  it("assigns monotonic seq and notifies subscribers", () => {
    const store = new JobStore();
    const job = store.create("hi");
    const seen: number[] = [];
    const unsub = store.subscribe(job.id, (e) => seen.push(e.seq));

    const a = store.append(job.id, { type: "stage_start", timestamp: "t0" });
    const b = store.append(job.id, { type: "stage_complete", timestamp: "t1" });
    expect(a.seq).toBe(0);
    expect(b.seq).toBe(1);
    expect(seen).toEqual([0, 1]);

    unsub();
    store.append(job.id, { type: "generation_complete", timestamp: "t2" });
    expect(seen).toEqual([0, 1]);
  });

  it("eventsSince returns only newer events", () => {
    const store = new JobStore();
    const job = store.create("hi");
    store.append(job.id, { type: "stage_start", timestamp: "t0" });
    store.append(job.id, { type: "stage_complete", timestamp: "t1" });
    expect(store.eventsSince(job.id, 0).map((e) => e.seq)).toEqual([1]);
  });
});
