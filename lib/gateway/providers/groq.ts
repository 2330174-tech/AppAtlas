import type { CompletionRequest, CompletionResult, Provider } from "../types";
import { ProviderHttpError } from "../types";

interface OpenAICompatResponse {
  choices?: Array<{ message?: { content?: string | null } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export class GroqProvider implements Provider {
  readonly name = "groq";

  constructor(
    private apiKey: string,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  supports(model: string): boolean {
    return model.startsWith("llama") || model.startsWith("mixtral");
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const res = await this.fetchImpl("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: req.model,
        temperature: req.temperature ?? 0.2,
        max_tokens: req.maxTokens ?? 2048,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
      }),
    });

    if (!res.ok) {
      throw new ProviderHttpError(res.status, await res.text());
    }

    const json = (await res.json()) as OpenAICompatResponse;
    return {
      text: json.choices?.[0]?.message?.content ?? "",
      usage: {
        promptTokens: json.usage?.prompt_tokens ?? 0,
        completionTokens: json.usage?.completion_tokens ?? 0,
      },
      model: req.model,
      provider: this.name,
    };
  }
}
