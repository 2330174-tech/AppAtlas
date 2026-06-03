import type { CompletionRequest, CompletionResult, Provider } from "../types";
import { ProviderHttpError } from "../types";

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  };
}

export class GeminiProvider implements Provider {
  readonly name = "gemini";

  constructor(
    private apiKey: string,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  supports(model: string): boolean {
    return model.startsWith("gemini");
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${req.model}:generateContent?key=${this.apiKey}`;
    const res = await this.fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [
          { role: "user", parts: [{ text: req.system + "\n\n" + req.user }] },
        ],
        generationConfig: { responseMimeType: "application/json" },
      }),
    });

    if (!res.ok) {
      throw new ProviderHttpError(res.status, await res.text());
    }

    const json = (await res.json()) as GeminiResponse;
    // Gemini 2.5 reasoning models bill thinking tokens (thoughtsTokenCount)
    // separately from the visible answer (candidatesTokenCount); count both.
    const completionTokens =
      (json.usageMetadata?.candidatesTokenCount ?? 0) +
      (json.usageMetadata?.thoughtsTokenCount ?? 0);
    return {
      text: json.candidates?.[0]?.content?.parts?.[0]?.text ?? "",
      usage: {
        promptTokens: json.usageMetadata?.promptTokenCount ?? 0,
        completionTokens,
      },
      model: req.model,
      provider: this.name,
    };
  }
}
