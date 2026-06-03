import type { StageName } from "@/lib/types/jobs";

export interface ModelRef {
  provider: string;
  model: string;
}

export interface StageRoute {
  primary: ModelRef;
  fallback: ModelRef;
  escalation: ModelRef;
  maxRepairAttempts: number;
}

// Live default provider: Google Gemini (the configured key serves Gemini 2.5).
// Fast/cheap tier -> gemini-2.5-flash; capable tier -> gemini-2.5-pro.
// Fallback/escalation stay within Gemini so a transient failure does not silently
// drop to the mock provider. Other providers remain fully configurable here.
// Live default provider: Google Gemini. The configured free-tier key serves the
// 2.5 flash family only (gemini-2.5-pro and gemini-2.0-flash are blocked on free
// tier, limit 0). Fast tier -> gemini-2.5-flash-lite; capable tier -> gemini-2.5-flash.
// On a paid key, swap the schema/appspec primary to gemini-2.5-pro. Other
// providers remain fully configurable here — nothing is hardcoded in stage code.
export const ROUTING: Record<StageName, StageRoute> = {
  intent: {
    primary: { provider: "gemini", model: "gemini-2.5-flash-lite" },
    fallback: { provider: "gemini", model: "gemini-2.5-flash" },
    escalation: { provider: "gemini", model: "gemini-2.5-flash" },
    maxRepairAttempts: 2,
  },
  schema: {
    primary: { provider: "gemini", model: "gemini-2.5-flash" },
    fallback: { provider: "gemini", model: "gemini-2.5-flash-lite" },
    escalation: { provider: "gemini", model: "gemini-2.5-flash" },
    maxRepairAttempts: 2,
  },
  appspec: {
    primary: { provider: "gemini", model: "gemini-2.5-flash" },
    fallback: { provider: "gemini", model: "gemini-2.5-flash-lite" },
    escalation: { provider: "gemini", model: "gemini-2.5-flash" },
    maxRepairAttempts: 2,
  },
};

export const OPENROUTER_EQUIVALENT: Record<string, string> = {
  "gpt-4o": "openai/gpt-4o",
  "gpt-4o-mini": "openai/gpt-4o-mini",
  "claude-sonnet-4-6": "anthropic/claude-3.5-sonnet",
  "gemini-2.5-pro": "google/gemini-2.5-pro",
  "gemini-2.5-flash": "google/gemini-2.5-flash",
  "llama-3.3-70b-versatile": "meta-llama/llama-3.3-70b-instruct",
};

/** Provider API keys the gateway understands. Order is informational only. */
const PROVIDER_KEYS = [
  "GEMINI_API_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "GROQ_API_KEY",
  "OPENROUTER_API_KEY",
  "MISTRAL_API_KEY",
  "DEEPSEEK_API_KEY",
  "GOOGLE_AI_API_KEY",
] as const;

/** Use the deterministic mock when explicitly forced, or when no real key is configured. */
export function useMock(): boolean {
  if (process.env.USE_MOCK_PROVIDER === "true") return true;
  return !PROVIDER_KEYS.some((k) => Boolean(process.env[k]));
}
