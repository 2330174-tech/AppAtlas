import OpenAI from "openai";
import type { CompletionRequest, CompletionResult, Provider } from "../types";
import { ProviderHttpError } from "../types";

export class OpenAIProvider implements Provider {
  readonly name = "openai";
  private client: OpenAI;

  constructor(apiKey: string, client?: OpenAI) {
    this.client = client ?? new OpenAI({ apiKey });
  }

  supports(model: string): boolean {
    return model.startsWith("gpt");
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    let resp;
    try {
      resp = await this.client.chat.completions.create({
        model: req.model,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
        max_tokens: req.maxTokens ?? 2048,
      });
    } catch (err) {
      const status = (err as { status?: unknown }).status;
      if (typeof status === "number" && (status === 429 || status >= 500)) {
        throw new ProviderHttpError(status, err instanceof Error ? err.message : String(err));
      }
      throw err;
    }

    return {
      text: resp.choices?.[0]?.message?.content ?? "",
      usage: {
        promptTokens: resp.usage?.prompt_tokens ?? 0,
        completionTokens: resp.usage?.completion_tokens ?? 0,
      },
      model: req.model,
      provider: this.name,
    };
  }
}
