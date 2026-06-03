import type { CompletionRequest, CompletionResult, Provider } from "../types";
import { ProviderHttpError } from "../types";

interface AnthropicResponse {
  content?: Array<{ text?: string }>;
  usage?: { input_tokens?: number; output_tokens?: number };
}

export class AnthropicProvider implements Provider {
  readonly name = "anthropic";

  constructor(
    private apiKey: string,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  supports(model: string): boolean {
    return model.startsWith("claude");
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const res = await this.fetchImpl("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: req.model,
        max_tokens: req.maxTokens ?? 2048,
        system: req.system,
        messages: [{ role: "user", content: req.user }],
      }),
    });

    if (!res.ok) {
      throw new ProviderHttpError(res.status, await res.text());
    }

    const json = (await res.json()) as AnthropicResponse;
    return {
      text: json.content?.[0]?.text ?? "",
      usage: {
        promptTokens: json.usage?.input_tokens ?? 0,
        completionTokens: json.usage?.output_tokens ?? 0,
      },
      model: req.model,
      provider: this.name,
    };
  }
}
