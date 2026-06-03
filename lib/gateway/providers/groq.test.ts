import { describe, it, expect } from "vitest";
import { GroqProvider } from "@/lib/gateway/providers/groq";
import { ProviderHttpError } from "@/lib/gateway/types";
import type { CompletionRequest } from "@/lib/gateway/types";

const req: CompletionRequest = {
  system: "sys",
  user: "usr",
  model: "llama-3.3-70b-versatile",
};

describe("GroqProvider", () => {
  it("supports llama and mixtral models only", () => {
    const p = new GroqProvider("key");
    expect(p.supports("llama-3.3-70b-versatile")).toBe(true);
    expect(p.supports("mixtral-8x7b")).toBe(true);
    expect(p.supports("gpt-4o")).toBe(false);
  });

  it("rejects with ProviderHttpError on a 429 response", async () => {
    const fakeFetch: typeof fetch = async () =>
      new Response("rate limited", { status: 429 });
    const p = new GroqProvider("key", fakeFetch);
    await expect(p.complete(req)).rejects.toBeInstanceOf(ProviderHttpError);
  });

  it("parses a successful OpenAI-compatible response", async () => {
    const fakeFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"ok":1}' } }],
          usage: { prompt_tokens: 5, completion_tokens: 3 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    const p = new GroqProvider("key", fakeFetch);
    const r = await p.complete(req);
    expect(r.text).toBe('{"ok":1}');
    expect(r.usage.promptTokens).toBe(5);
    expect(r.usage.completionTokens).toBe(3);
    expect(r.provider).toBe("groq");
    expect(r.model).toBe("llama-3.3-70b-versatile");
  });
});
