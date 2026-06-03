export interface EvalPrompt {
  id: number;
  label: string;
  prompt: string;
  expectedIntegrations: string[];
}

/**
 * The 12 evaluation task prompts (verbatim), each with a short label and the
 * set of integrations the pipeline is expected to detect. Edge-case prompts
 * (8-12) are intentionally under-specified / over-specified and expect no
 * integration to be detected.
 */
export const EVAL_PROMPTS: EvalPrompt[] = [
  {
    id: 1,
    label: "Real-estate CRM (WhatsApp on deal close)",
    prompt:
      "Build a CRM for a real estate agency. Agents manage leads, properties, and deals. Admin sees analytics. WhatsApp notifications when a deal closes.",
    expectedIntegrations: ["whatsapp"],
  },
  {
    id: 2,
    label: "Engineering task manager (Slack on overdue)",
    prompt:
      "Task manager for an engineering team. Tasks have due dates, assignees, priorities, and status. Team lead gets a Slack message when a task is overdue.",
    expectedIntegrations: ["slack"],
  },
  {
    id: 3,
    label: "Warehouse inventory (email on low stock)",
    prompt:
      "Inventory system for a warehouse. Products, stock movements, suppliers. Low stock triggers an email alert.",
    expectedIntegrations: ["gmail"],
  },
  {
    id: 4,
    label: "HR tool (Slack on leave approved)",
    prompt:
      "HR tool for a 50-person company. Track employees, leave requests, and performance reviews. Notify manager on Slack when leave is approved.",
    expectedIntegrations: ["slack"],
  },
  {
    id: 5,
    label: "E-commerce backend (Stripe + Gmail)",
    prompt:
      "E-commerce backend. Products, orders, customers, payments via Stripe. Order confirmation sent via Gmail.",
    expectedIntegrations: ["stripe", "gmail"],
  },
  {
    id: 6,
    label: "Event platform (WhatsApp confirmation)",
    prompt:
      "Event management platform. Organizers create events, attendees register, QR check-in at the door. Confirmation via WhatsApp.",
    expectedIntegrations: ["whatsapp"],
  },
  {
    id: 7,
    label: "Project tracker (Jira + Google Sheets)",
    prompt:
      "Project tracker. Projects, milestones, tasks. Sync tasks to Jira. Update a Google Sheet with weekly progress.",
    expectedIntegrations: ["jira", "google_sheets"],
  },
  {
    id: 8,
    label: "Edge: minimal prompt",
    prompt: "An app.",
    expectedIntegrations: [],
  },
  {
    id: 9,
    label: "Edge: vague analogy",
    prompt: "Build something like Notion for doctors.",
    expectedIntegrations: [],
  },
  {
    id: 10,
    label: "Edge: kitchen-sink feature dump",
    prompt:
      "A platform with login, payments, roles, real-time chat, file uploads, native mobile, analytics, and a marketplace.",
    expectedIntegrations: [],
  },
  {
    id: 11,
    label: "Edge: three apps in one",
    prompt: "A CRM but also a project manager but also an invoicing tool.",
    expectedIntegrations: [],
  },
  {
    id: 12,
    label: "Edge: underspecified 'smart'",
    prompt: "Task manager, but make it smart.",
    expectedIntegrations: [],
  },
];
