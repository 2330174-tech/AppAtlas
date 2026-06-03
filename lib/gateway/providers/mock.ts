import type { CompletionRequest, CompletionResult, Provider } from "../types";
import {
  mockIntent,
  mockSchema,
  mockAppSpec,
  stripFirstField,
  injectBadRef,
} from "../mock-fixtures";

function tokens(s: string): number {
  return Math.max(1, Math.ceil(s.length / 4));
}

export class MockProvider implements Provider {
  readonly name = "mock";

  supports(model: string): boolean {
    return model === "mock";
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    let obj: unknown = {};
    if (req.stage === "intent") obj = mockIntent(req.user);
    else if (req.stage === "schema") obj = mockSchema(req.user);
    else if (req.stage === "appspec") obj = mockAppSpec(req.user);

    let text = JSON.stringify(obj, null, 2);
    switch (req.fault) {
      case "malformed":
        text = text.slice(0, -3) + ",,, }";
        break;
      case "truncated":
        text = text.slice(0, Math.floor(text.length * 0.6));
        break;
      case "garbage":
        text = "Sure! Here is your JSON:\n" + text + "\nHope that helps!";
        break;
      case "missing_field":
        text = JSON.stringify(stripFirstField(obj));
        break;
      case "bad_ref":
        text = injectBadRef(text);
        break;
      default:
        break;
    }

    return {
      text,
      usage: {
        promptTokens: tokens(req.system + req.user),
        completionTokens: tokens(text),
      },
      model: "mock",
      provider: "mock",
    };
  }
}
