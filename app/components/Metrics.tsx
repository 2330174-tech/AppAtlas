import { Card } from "./ui";

interface MetricsProps {
  jobId: string | null;
  status?: string;
  totalUsd?: number;
  totalTokens?: number;
  latencyByStage?: Record<string, number>;
  events: number;
}

function formatLatency(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${ms}ms`;
}

function formatStatus(status: string | undefined): string {
  if (status === undefined) return "Idle";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <p className="text-[10px] uppercase tracking-wide text-zinc-500">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-zinc-100">{value}</p>
    </Card>
  );
}

export default function Metrics({
  jobId,
  status,
  totalUsd,
  totalTokens,
  latencyByStage,
  events,
}: MetricsProps) {
  if (jobId === null) return null;

  const totalLatency = Object.values(latencyByStage ?? {}).reduce(
    (sum, v) => sum + v,
    0,
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Status" value={formatStatus(status)} />
        <Stat label="Cost (USD)" value={`$${(totalUsd ?? 0).toFixed(4)}`} />
        <Stat
          label="Tokens"
          value={(totalTokens ?? 0).toLocaleString("en-US")}
        />
        <Stat label="Total latency" value={formatLatency(totalLatency)} />
      </div>
      <p className="flex items-center gap-2 px-1 text-[11px] text-zinc-500">
        <span className="truncate font-mono" title={jobId}>
          {jobId}
        </span>
        <span aria-hidden>·</span>
        <span className="shrink-0">{events} events</span>
      </p>
    </div>
  );
}
