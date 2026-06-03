export const COST_TABLE: Record<string, { in: number; out: number }> = {
  "gpt-4o": { in: 0.0025, out: 0.01 },
  "gpt-4o-mini": { in: 0.00015, out: 0.0006 },
  "claude-sonnet-4-6": { in: 0.003, out: 0.015 },
  "claude-haiku-4-5": { in: 0.0008, out: 0.004 },
  "llama-3.3-70b-versatile": { in: 0.00059, out: 0.00079 },
  "gemini-1.5-flash": { in: 0.000075, out: 0.0003 },
  "gemini-1.5-pro": { in: 0.00125, out: 0.005 },
  "gemini-2.5-flash": { in: 0.0003, out: 0.0025 },
  "gemini-2.5-flash-lite": { in: 0.0001, out: 0.0004 },
  "gemini-2.5-pro": { in: 0.00125, out: 0.01 },
  "gemini-2.0-flash": { in: 0.0001, out: 0.0004 },
  "openrouter/auto": { in: 0.001, out: 0.002 },
  mock: { in: 0, out: 0 },
};

export function estimateCost(
  model: string,
  promptTokens: number,
  completionTokens: number,
): number {
  const rate = COST_TABLE[model] ?? { in: 0, out: 0 };
  return (promptTokens / 1000) * rate.in + (completionTokens / 1000) * rate.out;
}
