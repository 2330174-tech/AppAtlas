import { randomUUID } from "node:crypto";
import type {
  Job,
  JobEvent,
  StageName,
  StageRecord,
  CostRecord,
  RepairLogEntry,
} from "@/lib/types/jobs";
import type { AppIntent } from "@/lib/types/intent";
import type { DataSchema } from "@/lib/types/schema";
import type { AppSpec } from "@/lib/types/appspec";

const STAGE_ORDER: StageName[] = ["intent", "schema", "appspec"];

/**
 * In-memory job store. Holds jobs and per-job event subscribers. Events carry a
 * monotonic `seq` so consumers (e.g. SSE) can resume from a known cursor.
 */
export class JobStore {
  private jobs = new Map<string, Job>();
  private subscribers = new Map<string, Set<(e: JobEvent) => void>>();

  create(prompt: string): Job {
    const id = randomUUID();
    const stages: StageRecord[] = STAGE_ORDER.map((name) => ({
      name,
      status: "pending",
      retryCount: 0,
    }));
    const job: Job = {
      id,
      prompt,
      status: "running",
      createdAt: new Date().toISOString(),
      stages,
      repairLog: [],
      costs: [],
      events: [],
    };
    this.jobs.set(id, job);
    return job;
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  /** Append an event: assigns seq = events.length, stores it, notifies subscribers. */
  append(id: string, event: Omit<JobEvent, "seq">): JobEvent {
    const job = this.jobs.get(id);
    if (job === undefined) {
      throw new Error(`Cannot append event: unknown job "${id}"`);
    }
    const stored: JobEvent = { ...event, seq: job.events.length };
    job.events.push(stored);

    const subs = this.subscribers.get(id);
    if (subs !== undefined) {
      for (const cb of subs) cb(stored);
    }
    return stored;
  }

  /** Subscribe to future events for a job. Returns an unsubscribe function. */
  subscribe(id: string, cb: (e: JobEvent) => void): () => void {
    let subs = this.subscribers.get(id);
    if (subs === undefined) {
      subs = new Set();
      this.subscribers.set(id, subs);
    }
    subs.add(cb);
    return () => {
      const current = this.subscribers.get(id);
      if (current !== undefined) {
        current.delete(cb);
        if (current.size === 0) this.subscribers.delete(id);
      }
    };
  }

  /** Events with seq strictly greater than lastSeq. */
  eventsSince(id: string, lastSeq: number): JobEvent[] {
    const job = this.jobs.get(id);
    if (job === undefined) return [];
    return job.events.filter((e) => e.seq > lastSeq);
  }

  setStage(id: string, name: StageName, patch: Partial<StageRecord>): void {
    const job = this.jobs.get(id);
    if (job === undefined) return;
    const idx = job.stages.findIndex((s) => s.name === name);
    if (idx === -1) return;
    const current = job.stages[idx];
    if (current === undefined) return;
    job.stages[idx] = { ...current, ...patch };
  }

  setIntent(id: string, intent: AppIntent): void {
    const job = this.jobs.get(id);
    if (job === undefined) return;
    job.intent = intent;
  }

  setSchema(id: string, schema: DataSchema): void {
    const job = this.jobs.get(id);
    if (job === undefined) return;
    job.schema = schema;
  }

  setAppSpec(id: string, appSpec: AppSpec): void {
    const job = this.jobs.get(id);
    if (job === undefined) return;
    job.appSpec = appSpec;
  }

  addCost(id: string, cost: CostRecord): void {
    const job = this.jobs.get(id);
    if (job === undefined) return;
    job.costs.push(cost);
  }

  /** Replace the job's repair log with the accumulated entries. */
  addRepairLog(id: string, entries: RepairLogEntry[]): void {
    const job = this.jobs.get(id);
    if (job === undefined) return;
    job.repairLog = [...entries];
  }

  setStatus(id: string, status: Job["status"]): void {
    const job = this.jobs.get(id);
    if (job === undefined) return;
    job.status = status;
  }

  setError(id: string, error: string): void {
    const job = this.jobs.get(id);
    if (job === undefined) return;
    job.error = error;
  }
}
