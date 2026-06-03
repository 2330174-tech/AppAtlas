import type { RepairLogEntry } from "@/lib/types/jobs";

/**
 * Accumulates a chronological audit trail of repair attempts.
 * Every targeted fix, escalation, or structural recovery records one entry,
 * so the pipeline can prove repairs were targeted (not blind retries).
 */
export class RepairLogger {
  private log: RepairLogEntry[] = [];

  record(entry: Omit<RepairLogEntry, "at"> & { at?: string }): void {
    this.log.push({ ...entry, at: entry.at ?? new Date().toISOString() });
  }

  entries(): RepairLogEntry[] {
    return [...this.log];
  }
}
