"use client";

import { useState } from "react";
import type { IntegrationDef } from "./types";
import { Badge, Chip } from "./ui";

interface IntegrationPanelProps {
  integrations: IntegrationDef[];
}

type Filter = "all" | "implemented" | "stubs";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "implemented", label: "Implemented" },
  { key: "stubs", label: "Stubs" },
];

export default function IntegrationPanel({ integrations }: IntegrationPanelProps) {
  const [filter, setFilter] = useState<Filter>("all");

  const sorted = [...integrations].sort((a, b) => {
    if (a.implemented === b.implemented) return 0;
    return a.implemented ? -1 : 1;
  });

  const visible = sorted.filter((it) => {
    if (filter === "implemented") return it.implemented;
    if (filter === "stubs") return !it.implemented;
    return true;
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-zinc-300">
          Supported Integrations
          <span className="ml-2 text-xs font-normal text-zinc-500">
            ({integrations.length})
          </span>
        </h2>
        <div className="flex gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`rounded-md border px-2.5 py-1 text-xs ${
                filter === f.key
                  ? "border-emerald-600 bg-emerald-600/20 text-emerald-300"
                  : "border-zinc-700 text-zinc-400 hover:border-zinc-600 hover:text-zinc-300"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-zinc-500">No integrations to show.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((it) => (
            <div
              key={it.id}
              className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/60 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-zinc-100">
                    {it.displayName}
                  </p>
                  <p className="truncate font-mono text-xs text-zinc-500">{it.id}</p>
                </div>
                <Badge tone={it.implemented ? "emerald" : "zinc"}>
                  {it.implemented ? "implemented" : "stub"}
                </Badge>
              </div>

              <div>
                <Badge tone="blue">{it.authType}</Badge>
              </div>

              {it.triggers.length > 0 && (
                <div className="flex flex-col gap-1">
                  <p className="text-[10px] uppercase tracking-wide text-zinc-500">
                    Triggers
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {it.triggers.map((t) => (
                      <Badge key={t.event} tone="amber" title={t.description}>
                        {t.event}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {it.actions.length > 0 && (
                <div className="flex flex-col gap-1">
                  <p className="text-[10px] uppercase tracking-wide text-zinc-500">
                    Actions
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {it.actions.map((a) => (
                      <Chip key={a.id} mono title={a.description}>
                        {a.id}
                      </Chip>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
