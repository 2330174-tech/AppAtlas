import { describe, it, expect } from "vitest";
import { IntegrationDefSchema } from "@/lib/types/integrations";

describe("IntegrationDefSchema", () => {
  const validSlackIntegration = {
    id: "slack",
    displayName: "Slack",
    authType: "oauth2",
    implemented: true,
    triggers: [
      {
        event: "created",
        description: "Fires when a new record is created",
      },
    ],
    actions: [
      {
        id: "sendMessage",
        description: "Send a message to a Slack channel",
        inputSchema: {
          channel: "string",
          message: "string",
        },
        outputSchema: {
          ts: "string",
          ok: "string",
        },
      },
    ],
  };

  it("parses a valid integration def (slack-like) with one trigger event and one action", () => {
    const result = IntegrationDefSchema.safeParse(validSlackIntegration);
    expect(result.success).toBe(true);
  });

  it("rejects an invalid authType", () => {
    const result = IntegrationDefSchema.safeParse({
      ...validSlackIntegration,
      authType: "basic_auth",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a trigger with an invalid event type", () => {
    const result = IntegrationDefSchema.safeParse({
      ...validSlackIntegration,
      triggers: [{ event: "published", description: "invalid event" }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects an action with empty id", () => {
    const result = IntegrationDefSchema.safeParse({
      ...validSlackIntegration,
      actions: [
        {
          id: "",
          description: "bad action",
          inputSchema: {},
          outputSchema: {},
        },
      ],
    });
    expect(result.success).toBe(false);
  });
});
