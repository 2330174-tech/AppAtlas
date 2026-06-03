import type { ReactNode } from "react";

export type Tone = "zinc" | "emerald" | "amber" | "blue" | "purple" | "red";

const TONES: Record<Tone, string> = {
  zinc: "bg-zinc-800 text-zinc-300 border-zinc-700",
  emerald: "bg-emerald-600/20 text-emerald-300 border-emerald-700",
  amber: "bg-amber-600/20 text-amber-300 border-amber-700",
  blue: "bg-blue-600/20 text-blue-300 border-blue-700",
  purple: "bg-purple-600/20 text-purple-300 border-purple-700",
  red: "bg-red-600/20 text-red-300 border-red-700",
};

export function Badge({
  children,
  tone = "zinc",
  title,
}: {
  children: ReactNode;
  tone?: Tone;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-lg border border-zinc-800 bg-zinc-900/60 p-3 ${className}`}
    >
      {children}
    </div>
  );
}

export function Chip({
  children,
  mono = false,
  title,
}: {
  children: ReactNode;
  mono?: boolean;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={`rounded bg-zinc-800 px-1.5 py-0.5 text-xs text-zinc-300 ${mono ? "font-mono" : ""}`}
    >
      {children}
    </span>
  );
}

const DOT_TONES: Record<Tone, string> = {
  zinc: "border-zinc-600",
  emerald: "bg-emerald-500 border-emerald-500",
  amber: "bg-amber-500 border-amber-500",
  blue: "bg-blue-500 border-blue-500",
  purple: "bg-purple-500 border-purple-500",
  red: "bg-red-500 border-red-500",
};

export function StatusDot({
  tone,
  filled = true,
  children,
}: {
  tone: Tone;
  filled?: boolean;
  children?: ReactNode;
}) {
  return (
    <span
      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold leading-none ${
        filled ? DOT_TONES[tone] : "border-zinc-600 bg-transparent"
      } ${tone === "zinc" ? "text-zinc-500" : "text-zinc-950"}`}
    >
      {children}
    </span>
  );
}
