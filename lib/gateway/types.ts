export interface Usage {
  promptTokens: number;
  completionTokens: number;
}

export interface CompletionRequest {
  system: string;
  user: string;
  model: string;
  temperature?: number;
  maxTokens?: number;
  /** mock-only fault injection */
  fault?: "none" | "malformed" | "truncated" | "garbage" | "missing_field" | "bad_ref";
  stage?: "intent" | "schema" | "appspec";
}

export interface CompletionResult {
  text: string;
  usage: Usage;
  model: string;
  provider: string;
}

export interface Provider {
  readonly name: string;
  supports(model: string): boolean;
  complete(req: CompletionRequest): Promise<CompletionResult>;
}

export class ProviderHttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ProviderHttpError";
  }
}
