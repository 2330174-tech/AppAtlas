import { describe, it, expect } from "vitest";
import { Gateway } from "@/lib/gateway/gateway";
import { ProviderHttpError } from "@/lib/gateway/types";
import type { CompletionRequest, CompletionResult, Provider } from "@/lib/gateway/types";

function fixedProvider(name: string, text: string): Provider {
  return {
    name,
    supports: () => true,
    async complete(req: CompletionRequest): Promise<CompletionResult> {
      return {
        text,
        usage: { promptTokens: 10, completionTokens: 10 },
        model: req.model,
        provider: name,
      };
    },
  };
}

function throwingProvider(name: string, status: number): Provider {
  return {
    name,
    supports: () => true,
    async complete(): Promise<CompletionResult> {
      throw new ProviderHttpError(status, "boom");
    },
  };
}

describe("Gateway", () => {
  it("runs a provider and returns text + non-negative cost", async () => {
    const gw = new Gateway({ openai: fixedProvider("openai", '{"ok":1}') });
    const { result, cost } = await gw.run(
      { provider: "openai", model: "gpt-4o" },
      { system: "s", user: "u", stage: "intent" },
    );
    expect(result.text).toContain("ok");
    expect(cost.usd).toBeGreaterThanOrEqual(0);
    expect(cost.provider).toBe("openai");
  });

  it("falls back to openrouter on a 429", async () => {
    const gw = new Gateway({
      openai: throwingProvider("openai", 429),
      openrouter: fixedProvider("openrouter", '{"ok":1}'),
    });
    const { result } = await gw.run(
      { provider: "openai", model: "gpt-4o" },
      { system: "s", user: "u", stage: "schema" },
    );
    expect(result.provider).toBe("openrouter");
  });

  it("falls back to mock when the named provider is missing", async () => {
    const { MockProvider } = await import("@/lib/gateway/providers/mock");
    const gw = new Gateway({ mock: new MockProvider() });
    const { result } = await gw.run(
      { provider: "openai", model: "gpt-4o" },
      { system: "s", user: "a crm app", stage: "intent" },
    );
    expect(result.provider).toBe("mock");
  });

  it("has() reflects the provider map", () => {
    const gw = new Gateway({ openai: fixedProvider("openai", "{}") });
    expect(gw.has("openai")).toBe(true);
    expect(gw.has("groq")).toBe(false);
  });
});
