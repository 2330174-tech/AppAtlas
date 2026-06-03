"use client";

interface PromptInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  submitting: boolean;
}

const EXAMPLES: { label: string; prompt: string }[] = [
  {
    label: "CRM",
    prompt:
      "Build a CRM for a real estate agency. Agents manage Contacts and Deals, " +
      "track deal stages, and get notified in Slack when a deal closes.",
  },
  {
    label: "Task manager",
    prompt:
      "Build a task manager where Users create Projects and Tasks, assign tasks " +
      "to teammates, set due dates, and sync completed tasks to a calendar.",
  },
];

export default function PromptInput({
  value,
  onChange,
  onSubmit,
  submitting,
}: PromptInputProps) {
  return (
    <div className="flex flex-col gap-3">
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Describe the app you want to build…"
        rows={6}
        disabled={submitting}
        className="w-full resize-y rounded-md border border-zinc-700 bg-zinc-900 p-3 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-emerald-500 disabled:opacity-60"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onSubmit}
          disabled={submitting || value.trim().length === 0}
          className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-400"
        >
          {submitting ? "Generating…" : "Generate AppSpec"}
        </button>
        <span className="text-xs text-zinc-500">Examples:</span>
        {EXAMPLES.map((ex) => (
          <button
            key={ex.label}
            type="button"
            onClick={() => onChange(ex.prompt)}
            disabled={submitting}
            className="rounded-md border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:border-emerald-600 hover:text-emerald-400 disabled:opacity-50"
          >
            {ex.label}
          </button>
        ))}
      </div>
    </div>
  );
}
