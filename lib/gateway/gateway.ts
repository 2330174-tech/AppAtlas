import type { CompletionRequest, CompletionResult, Provider } from "./types";
import { ProviderHttpError } from "./types";
import type { ModelRef } from "./routing.config";
import { OPENROUTER_EQUIVALENT, useMock } from "./routing.config";
import { estimateCost } from "./cost";
import type { CostRecord } from "@/lib/types/jobs";
import { MockProvider } from "./providers/mock";
import { OpenAIProvider } from "./providers/openai";
import { AnthropicProvider } from "./providers/anthropic";
import { GroqProvider } from "./providers/groq";
import { GeminiProvider } from "./providers/gemini";
import { OpenRouterProvider } from "./providers/openrouter";

export class Gateway {
  constructor(private providers: Record<string, Provider>) {}

  has(provider: string): boolean {
    return provider in this.providers;
  }

  async run(
    ref: ModelRef,
    req: Omit<CompletionRequest, "model"> & { model?: string },
  ): Promise<{ result: CompletionResult; cost: CostRecord & { usd: number } }> {
    const mock = this.providers["mock"];
    const provider = this.providers[ref.provider] ?? mock;
    if (!provider) {
      throw new Error(`No provider available for "${ref.provider}" and no mock fallback.`);
    }

    let result: CompletionResult;
    try {
      result = await provider.complete({ ...req, model: ref.model });
    } catch (err) {
      const openrouter = this.providers["openrouter"];
      if (
        err instanceof ProviderHttpError &&
        (err.status === 429 || err.status >= 500) &&
        openrouter &&
        ref.provider !== "openrouter"
      ) {
        const orModel = OPENROUTER_EQUIVALENT[ref.model] ?? "openrouter/auto";
        result = await openrouter.complete({ ...req, model: orModel });
      } else {
        throw err;
      }
    }

    const costModel = result.model === "mock" ? "mock" : ref.model;
    const usd = estimateCost(
      costModel,
      result.usage.promptTokens,
      result.usage.completionTokens,
    );
    const cost: CostRecord & { usd: number } = {
      stage: req.stage ?? "intent",
      provider: result.provider,
      model: result.model,
      promptTokens: result.usage.promptTokens,
      completionTokens: result.usage.completionTokens,
      usd,
    };

    return { result, cost };
  }
}

export function buildGateway(): Gateway {
  if (useMock()) {
    return new Gateway({ mock: new MockProvider() });
  }

  const providers: Record<string, Provider> = {};
  if (process.env.OPENAI_API_KEY) {
    providers["openai"] = new OpenAIProvider(process.env.OPENAI_API_KEY);
  }
  if (process.env.ANTHROPIC_API_KEY) {
    providers["anthropic"] = new AnthropicProvider(process.env.ANTHROPIC_API_KEY);
  }
  if (process.env.GROQ_API_KEY) {
    providers["groq"] = new GroqProvider(process.env.GROQ_API_KEY);
  }
  if (process.env.GEMINI_API_KEY) {
    providers["gemini"] = new GeminiProvider(process.env.GEMINI_API_KEY);
  }
  if (process.env.OPENROUTER_API_KEY) {
    providers["openrouter"] = new OpenRouterProvider(process.env.OPENROUTER_API_KEY);
  }
  // Always include mock as a safety fallback.
  providers["mock"] = new MockProvider();

  return new Gateway(providers);
}
