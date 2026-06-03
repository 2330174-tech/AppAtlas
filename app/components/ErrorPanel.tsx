import type { RepairLogEntry, RepairOutcome } from "./types";
import { Badge, Chip, type Tone } from "./ui";

interface ErrorPanelProps {
  repairLog: RepairLogEntry[];
  error: string | null;
}

const OUTCOME_TONE: Record<RepairOutcome, Tone> = {
  repaired: "emerald",
  escalated: "amber",
  failed: "red",
};

function truncate(value: string, max = 200): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

export default function ErrorPanel({ repairLog, error }: ErrorPanelProps) {
  const hasError = error !== null && error.length > 0;

  if (!hasError && repairLog.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-zinc-300">Errors &amp; Repairs</h2>
        <p className="text-sm text-zinc-500">No errors or repairs.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-300">
        Errors &amp; Repairs
        {repairLog.length > 0 && (
          <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-xs font-normal tabular-nums text-zinc-400">
            {repairLog.length}
          </span>
        )}
      </h2>

      {hasError && (
        <div className="rounded-md border border-red-700 bg-red-950/50 p-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {repairLog.length > 0 && (
        <ul className="flex flex-col gap-2">
          {repairLog.map((entry, i) => (
            <li
              key={`${entry.stage}-${entry.at}-${i}`}
              className="rounded-md border border-zinc-800 bg-zinc-900/60 p-2.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Chip>{entry.stage}</Chip>
                <span className="font-mono text-xs text-zinc-400">
                  {entry.strategy}
                </span>
                <Badge tone={OUTCOME_TONE[entry.outcome]}>{entry.outcome}</Badge>
              </div>
              {entry.errorInput.length > 0 && (
                <p className="mt-2 font-mono text-xs text-zinc-400">
                  {truncate(entry.errorInput)}
                </p>
              )}
              {entry.detail !== undefined && entry.detail.length > 0 && (
                <p className="mt-1 text-xs text-zinc-500">{truncate(entry.detail)}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
