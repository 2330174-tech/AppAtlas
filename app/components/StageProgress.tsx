import type { StageName, StageStatus, StagesUiState } from "./types";
import { StatusDot, type Tone } from "./ui";

interface StageProgressProps {
  stages: StagesUiState;
}

const ROWS: { key: StageName; label: string }[] = [
  { key: "intent", label: "Intent" },
  { key: "schema", label: "Schema" },
  { key: "appspec", label: "App Spec" },
];

const STATUS_TONE: Record<StageStatus, Tone> = {
  pending: "zinc",
  running: "amber",
  complete: "emerald",
  failed: "red",
};

const STATUS_GLYPH: Record<StageStatus, string> = {
  pending: "",
  running: "",
  complete: "✓",
  failed: "✕",
};

function formatLatency(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${ms}ms`;
}

function truncate(value: string, max = 120): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

export default function StageProgress({ stages }: StageProgressProps) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold text-zinc-300">Pipeline</h2>
      <ol className="relative flex flex-col">
        {ROWS.map(({ key, label }, idx) => {
          const stage = stages[key];
          const tone = STATUS_TONE[stage.status];
          const isLast = idx === ROWS.length - 1;
          return (
            <li key={key} className="relative flex gap-3 pb-4 last:pb-0">
              {!isLast && (
                <span
                  aria-hidden
                  className="absolute left-3 top-6 h-full w-px -translate-x-1/2 bg-zinc-800"
                />
              )}
              <StatusDot tone={tone} filled={stage.status !== "pending"}>
                {STATUS_GLYPH[stage.status]}
              </StatusDot>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-zinc-200">{label}</span>
                  <div className="flex items-center gap-2">
                    {stage.status === "running" && (
                      <span className="text-xs text-amber-400">running</span>
                    )}
                    {stage.latencyMs !== undefined && (
                      <span className="text-xs tabular-nums text-zinc-500">
                        {formatLatency(stage.latencyMs)}
                      </span>
                    )}
                  </div>
                </div>
                {stage.status === "failed" &&
                  stage.error !== undefined &&
                  stage.error.length > 0 && (
                    <p className="mt-0.5 truncate text-xs text-red-400" title={stage.error}>
                      {truncate(stage.error)}
                    </p>
                  )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
