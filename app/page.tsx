"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import PromptInput from "./components/PromptInput";
import StageProgress from "./components/StageProgress";
import AppSpecPanel from "./components/AppSpecPanel";
import ErrorPanel from "./components/ErrorPanel";
import IntegrationPanel from "./components/IntegrationPanel";
import Metrics from "./components/Metrics";
import type {
  IntegrationDef,
  JobEvent,
  StagesUiState,
  StageName,
  StatusResponse,
} from "./components/types";

const INITIAL_STAGES: StagesUiState = {
  intent: { status: "pending" },
  schema: { status: "pending" },
  appspec: { status: "pending" },
};

function isStageName(value: string | undefined): value is StageName {
  return value === "intent" || value === "schema" || value === "appspec";
}

function StatusChip({
  hasJob,
  submitting,
  status,
}: {
  hasJob: boolean;
  submitting: boolean;
  status: StatusResponse["status"] | undefined;
}) {
  let label = "Idle";
  let cls = "border-zinc-700 bg-zinc-800 text-zinc-400";
  if (submitting || (hasJob && status === undefined)) {
    label = "Running";
    cls = "border-amber-600 bg-amber-600/20 text-amber-300";
  } else if (status === "running") {
    label = "Running";
    cls = "border-amber-600 bg-amber-600/20 text-amber-300";
  } else if (status === "complete") {
    label = "Complete";
    cls = "border-emerald-600 bg-emerald-600/20 text-emerald-300";
  } else if (status === "failed") {
    label = "Failed";
    cls = "border-red-600 bg-red-600/20 text-red-300";
  }
  return (
    <span
      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}
    >
      {label}
    </span>
  );
}

export default function Home() {
  const [prompt, setPrompt] = useState<string>("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [stages, setStages] = useState<StagesUiState>(INITIAL_STAGES);
  const [eventsLog, setEventsLog] = useState<JobEvent[]>([]);
  const [result, setResult] = useState<StatusResponse | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationDef[]>([]);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const sourceRef = useRef<EventSource | null>(null);

  // Load integrations on mount.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/integrations")
      .then((r) => (r.ok ? r.json() : []))
      .then((data: IntegrationDef[]) => {
        if (!cancelled) setIntegrations(data);
      })
      .catch(() => {
        /* non-fatal */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Clean up any open EventSource on unmount.
  useEffect(() => {
    return () => {
      sourceRef.current?.close();
    };
  }, []);

  const fetchStatus = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/generate/${id}`);
      if (!res.ok) return;
      const status = (await res.json()) as StatusResponse;
      setResult(status);
      // Backfill latency from the authoritative status payload.
      setStages((prev) => {
        const next: StagesUiState = { ...prev };
        for (const s of status.stages) {
          const cur = next[s.name];
          next[s.name] = {
            status: s.status,
            ...(s.latencyMs !== undefined ? { latencyMs: s.latencyMs } : {}),
            ...(cur.error !== undefined ? { error: cur.error } : {}),
          };
        }
        return next;
      });
      if (status.error !== null && status.error.length > 0) {
        setError(status.error);
      }
    } catch {
      /* swallow */
    } finally {
      setSubmitting(false);
    }
  }, []);

  const handleSubmit = useCallback(async () => {
    const trimmed = prompt.trim();
    if (trimmed.length === 0 || submitting) return;

    // Reset transient state.
    setSubmitting(true);
    setError(null);
    setResult(null);
    setEventsLog([]);
    setStages(INITIAL_STAGES);
    sourceRef.current?.close();
    sourceRef.current = null;

    let id: string;
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: trimmed }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? `Request failed (${res.status})`);
        setSubmitting(false);
        return;
      }
      const data = (await res.json()) as { jobId: string };
      id = data.jobId;
    } catch {
      setError("Failed to start generation.");
      setSubmitting(false);
      return;
    }

    setJobId(id);

    const source = new EventSource(`/api/generate/${id}/stream`);
    sourceRef.current = source;
    let completed = false;

    source.onmessage = (e: MessageEvent<string>) => {
      let evt: JobEvent;
      try {
        evt = JSON.parse(e.data) as JobEvent;
      } catch {
        return;
      }
      setEventsLog((prev) => [...prev, evt]);

      if (evt.type === "stage_start" && isStageName(evt.stage)) {
        const stage = evt.stage;
        setStages((prev) => ({ ...prev, [stage]: { status: "running" } }));
      } else if (evt.type === "stage_complete" && isStageName(evt.stage)) {
        const stage = evt.stage;
        setStages((prev) => ({
          ...prev,
          [stage]: { ...prev[stage], status: "complete" },
        }));
      } else if (evt.type === "stage_failed" && isStageName(evt.stage)) {
        const stage = evt.stage;
        const msg = evt.error;
        setStages((prev) => ({
          ...prev,
          [stage]: {
            status: "failed",
            ...(msg !== undefined ? { error: msg } : {}),
          },
        }));
        if (msg !== undefined) setError(msg);
      } else if (evt.type === "generation_complete") {
        completed = true;
        source.close();
        sourceRef.current = null;
        void fetchStatus(id);
      }
    };

    source.onerror = () => {
      source.close();
      sourceRef.current = null;
      // If the stream errored before completion, fall back to a status fetch.
      if (!completed) {
        void fetchStatus(id);
      }
    };
  }, [prompt, submitting, fetchStatus]);

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/80 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 px-4 py-3 md:px-6">
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-zinc-100">
              OneAtlas · AppSpec Pipeline
            </h1>
            <p className="truncate text-xs text-zinc-500">
              Natural language → validated AppSpec
            </p>
          </div>
          {jobId !== null && (
            <StatusChip
              hasJob={jobId !== null}
              submitting={submitting}
              status={result?.status}
            />
          )}
        </div>
      </header>

      <main className="mx-auto max-w-[1400px] px-4 py-6 md:px-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          {/* Left control rail */}
          <div className="flex flex-col gap-6 lg:col-span-2 lg:sticky lg:top-[73px] lg:self-start">
            <PromptInput
              value={prompt}
              onChange={setPrompt}
              onSubmit={handleSubmit}
              submitting={submitting}
            />
            <StageProgress stages={stages} />
            {result !== null && (
              <Metrics
                jobId={jobId}
                status={result.status}
                totalUsd={result.cost.totalUsd}
                totalTokens={result.cost.totalTokens}
                latencyByStage={result.latencyByStage}
                events={eventsLog.length}
              />
            )}
            <ErrorPanel repairLog={result?.repairLog ?? []} error={error} />
          </div>

          {/* Right output panel */}
          <div className="lg:col-span-3">
            <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-4">
              <AppSpecPanel
                appSpec={result?.appSpec ?? null}
                schema={result?.schema ?? null}
              />
            </div>
          </div>
        </div>

        {/* Full-width integrations panel */}
        <div className="mt-8 border-t border-zinc-800 pt-6">
          <IntegrationPanel integrations={integrations} />
        </div>
      </main>
    </div>
  );
}
