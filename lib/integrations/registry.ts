import {
  IntegrationDefSchema,
  type IntegrationDef,
} from "@/lib/types/integrations";

const rawRegistry: IntegrationDef[] = [
  // ─── Fully implemented integrations ────────────────────────────────────────

  {
    id: "slack",
    displayName: "Slack",
    authType: "oauth2",
    implemented: true,
    triggers: [
      {
        event: "status_changed",
        description: "Fires when a record's status changes",
      },
      {
        event: "created",
        description: "Fires when a new record is created",
      },
    ],
    actions: [
      {
        id: "send_message",
        description: "Send a message to a Slack channel",
        inputSchema: { channel: "string", text: "string" },
        outputSchema: { ts: "string" },
      },
      {
        id: "send_dm",
        description: "Send a direct message to a Slack user",
        inputSchema: { userId: "string", text: "string" },
        outputSchema: { ts: "string" },
      },
      {
        id: "post_block",
        description: "Post a Block Kit message to a Slack channel",
        inputSchema: { channel: "string", blocks: "object" },
        outputSchema: { ts: "string" },
      },
    ],
  },

  {
    id: "whatsapp",
    displayName: "WhatsApp",
    authType: "api_key",
    implemented: true,
    triggers: [
      {
        event: "created",
        description: "Fires when a new record is created",
      },
      {
        event: "status_changed",
        description: "Fires when a record's status changes",
      },
    ],
    actions: [
      {
        id: "send_template_message",
        description: "Send a WhatsApp template message",
        inputSchema: { to: "string", template: "string", variables: "object" },
        outputSchema: { messageId: "string" },
      },
      {
        id: "send_notification",
        description: "Send a plain WhatsApp notification",
        inputSchema: { to: "string", body: "string" },
        outputSchema: { messageId: "string" },
      },
    ],
  },

  {
    id: "gmail",
    displayName: "Gmail",
    authType: "oauth2",
    implemented: true,
    triggers: [
      {
        event: "created",
        description: "Fires when a new record is created",
      },
      {
        event: "updated",
        description: "Fires when a record is updated",
      },
    ],
    actions: [
      {
        id: "send_email",
        description: "Send an email via Gmail",
        inputSchema: { to: "string", subject: "string", body: "string" },
        outputSchema: { messageId: "string" },
      },
      {
        id: "create_calendar_event",
        description: "Create a Google Calendar event",
        inputSchema: { title: "string", start: "string", end: "string" },
        outputSchema: { eventId: "string" },
      },
    ],
  },

  {
    id: "stripe",
    displayName: "Stripe",
    authType: "api_key",
    implemented: true,
    triggers: [
      {
        event: "created",
        description: "Fires when a new record is created",
      },
      {
        event: "status_changed",
        description: "Fires when a payment or subscription status changes",
      },
    ],
    actions: [
      {
        id: "create_customer",
        description: "Create a Stripe customer",
        inputSchema: { email: "string", name: "string" },
        outputSchema: { customerId: "string" },
      },
      {
        id: "charge",
        description: "Charge a Stripe customer",
        inputSchema: {
          customerId: "string",
          amountCents: "number",
          currency: "string",
        },
        outputSchema: { chargeId: "string" },
      },
      {
        id: "issue_refund",
        description: "Issue a refund for a Stripe charge",
        inputSchema: { chargeId: "string", amountCents: "number" },
        outputSchema: { refundId: "string" },
      },
    ],
  },

  {
    id: "jira",
    displayName: "Jira",
    authType: "api_key",
    implemented: true,
    triggers: [
      {
        event: "created",
        description: "Fires when a new record is created",
      },
      {
        event: "status_changed",
        description: "Fires when a Jira issue status changes",
      },
    ],
    actions: [
      {
        id: "create_issue",
        description: "Create a Jira issue",
        inputSchema: {
          project: "string",
          summary: "string",
          description: "string",
          issueType: "string",
        },
        outputSchema: { issueKey: "string" },
      },
      {
        id: "update_status",
        description: "Update the status of a Jira issue",
        inputSchema: { issueKey: "string", status: "string" },
        outputSchema: { ok: "boolean" },
      },
      {
        id: "add_comment",
        description: "Add a comment to a Jira issue",
        inputSchema: { issueKey: "string", body: "string" },
        outputSchema: { commentId: "string" },
      },
    ],
  },

  {
    id: "google_sheets",
    displayName: "Google Sheets",
    authType: "oauth2",
    implemented: true,
    triggers: [
      {
        event: "created",
        description: "Fires when a new record is created",
      },
      {
        event: "updated",
        description: "Fires when a record is updated",
      },
    ],
    actions: [
      {
        id: "append_row",
        description: "Append a row to a Google Sheet",
        inputSchema: {
          spreadsheetId: "string",
          range: "string",
          values: "object",
        },
        outputSchema: { updatedRange: "string" },
      },
      {
        id: "update_cell",
        description: "Update a single cell in a Google Sheet",
        inputSchema: {
          spreadsheetId: "string",
          cell: "string",
          value: "string",
        },
        outputSchema: { ok: "boolean" },
      },
    ],
  },

  {
    id: "webhook",
    displayName: "Webhook",
    authType: "webhook_secret",
    implemented: true,
    triggers: [
      {
        event: "created",
        description: "Fires when a new record is created",
      },
      {
        event: "updated",
        description: "Fires when a record is updated",
      },
    ],
    actions: [
      {
        id: "post",
        description: "POST a payload to an external webhook URL",
        inputSchema: { url: "string", payload: "object", hmac: "string" },
        outputSchema: { status: "number" },
      },
    ],
  },

  // ─── Stub integrations (not yet implemented) ────────────────────────────────

  {
    id: "salesforce",
    displayName: "Salesforce",
    authType: "api_key",
    implemented: false,
    triggers: [
      {
        event: "created",
        description: "Not yet implemented — stub interface only",
      },
    ],
    actions: [
      {
        id: "sync_record",
        description: "Not yet implemented — stub interface only",
        inputSchema: { objectType: "string", recordId: "string" },
        outputSchema: { sfId: "string" },
      },
    ],
  },

  {
    id: "hubspot",
    displayName: "HubSpot",
    authType: "api_key",
    implemented: false,
    triggers: [
      {
        event: "created",
        description: "Not yet implemented — stub interface only",
      },
    ],
    actions: [
      {
        id: "upsert_contact",
        description: "Not yet implemented — stub interface only",
        inputSchema: { email: "string", properties: "object" },
        outputSchema: { contactId: "string" },
      },
    ],
  },

  {
    id: "notion",
    displayName: "Notion",
    authType: "oauth2",
    implemented: false,
    triggers: [
      {
        event: "created",
        description: "Not yet implemented — stub interface only",
      },
    ],
    actions: [
      {
        id: "create_page",
        description: "Not yet implemented — stub interface only",
        inputSchema: { databaseId: "string", properties: "object" },
        outputSchema: { pageId: "string" },
      },
    ],
  },

  {
    id: "airtable",
    displayName: "Airtable",
    authType: "api_key",
    implemented: false,
    triggers: [
      {
        event: "created",
        description: "Not yet implemented — stub interface only",
      },
    ],
    actions: [
      {
        id: "create_record",
        description: "Not yet implemented — stub interface only",
        inputSchema: { baseId: "string", tableId: "string", fields: "object" },
        outputSchema: { recordId: "string" },
      },
    ],
  },

  {
    id: "twilio_sms",
    displayName: "Twilio SMS",
    authType: "api_key",
    implemented: false,
    triggers: [
      {
        event: "created",
        description: "Not yet implemented — stub interface only",
      },
    ],
    actions: [
      {
        id: "send_sms",
        description: "Not yet implemented — stub interface only",
        inputSchema: { to: "string", body: "string" },
        outputSchema: { messageSid: "string" },
      },
    ],
  },

  {
    id: "github",
    displayName: "GitHub",
    authType: "oauth2",
    implemented: false,
    triggers: [
      {
        event: "created",
        description: "Not yet implemented — stub interface only",
      },
    ],
    actions: [
      {
        id: "create_issue",
        description: "Not yet implemented — stub interface only",
        inputSchema: { repo: "string", title: "string", body: "string" },
        outputSchema: { issueNumber: "number" },
      },
    ],
  },

  {
    id: "zapier",
    displayName: "Zapier",
    authType: "webhook_secret",
    implemented: false,
    triggers: [
      {
        event: "created",
        description: "Not yet implemented — stub interface only",
      },
    ],
    actions: [
      {
        id: "send_payload",
        description: "Not yet implemented — stub interface only",
        inputSchema: { hookUrl: "string", data: "object" },
        outputSchema: { status: "number" },
      },
    ],
  },
];

// Validate every entry at module load time (throws in development if misconfigured)
export const REGISTRY: IntegrationDef[] = rawRegistry.map((entry) => {
  const result = IntegrationDefSchema.parse(entry);
  return result;
});

export function getRegistry(): IntegrationDef[] {
  return REGISTRY;
}

export function getIntegration(id: string): IntegrationDef | undefined {
  return REGISTRY.find((def) => def.id === id);
}

export function isValidAction(id: string, actionId: string): boolean {
  const def = getIntegration(id);
  if (def === undefined) return false;
  return def.actions.some((a) => a.id === actionId);
}

/**
 * Maps prompt-friendly words to canonical registry integration ids.
 */
export const INTEGRATION_ALIASES: Record<string, string> = {
  whatsapp: "whatsapp",
  slack: "slack",
  email: "gmail",
  gmail: "gmail",
  stripe: "stripe",
  jira: "jira",
  "google sheet": "google_sheets",
  "google sheets": "google_sheets",
  sheets: "google_sheets",
  sheet: "google_sheets",
  webhook: "webhook",
  notion: "notion",
  airtable: "airtable",
  salesforce: "salesforce",
  hubspot: "hubspot",
  github: "github",
  zapier: "zapier",
  sms: "twilio_sms",
  twilio: "twilio_sms",
};

/**
 * Resolves a user-supplied word to a registry id.
 * - Lowercases and trims the input.
 * - Checks INTEGRATION_ALIASES first.
 * - Falls back to checking whether the word is already a known registry id.
 * - Returns undefined if nothing matches.
 */
export function resolveIntegrationId(word: string): string | undefined {
  const normalised = word.toLowerCase().trim();
  const alias = INTEGRATION_ALIASES[normalised];
  if (alias !== undefined) return alias;
  if (getIntegration(normalised) !== undefined) return normalised;
  return undefined;
}
