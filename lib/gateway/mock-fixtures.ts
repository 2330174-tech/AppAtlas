import type { AppIntent, AppType } from "@/lib/types/intent";
import type { DataSchema, EntitySchema, Field } from "@/lib/types/schema";
import type { AppSpec, Page, ApiEndpoint, WorkflowStub } from "@/lib/types/appspec";

function snakeCase(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[\s-]+/g, "_")
    .toLowerCase();
}

function detectAppType(prompt: string): AppType {
  const p = prompt.toLowerCase();
  if (/\b(crm|lead|deal)\b/.test(p)) return "crm";
  if (/\b(task|project|milestone)\b/.test(p)) return "project_management";
  if (/\b(inventory|stock|warehouse|supplier)\b/.test(p)) return "inventory";
  if (/\b(hr|employee|leave)\b/.test(p)) return "hr_tool";
  if (/\b(shop|ecommerce|order|product|payment)\b/.test(p)) return "ecommerce";
  if (/\b(event|content|blog)\b/.test(p)) return "content_platform";
  if (/\b(analytics|dashboard|report)\b/.test(p)) return "analytics";
  return "custom";
}

function detectIntegrations(prompt: string): string[] {
  const p = prompt.toLowerCase();
  const out: string[] = [];
  if (p.includes("whatsapp")) out.push("whatsapp");
  if (p.includes("slack")) out.push("slack");
  if (p.includes("email") || p.includes("gmail")) out.push("gmail");
  if (p.includes("stripe")) out.push("stripe");
  if (p.includes("jira")) out.push("jira");
  if (p.includes("google sheet") || p.includes("sheets")) out.push("google_sheets");
  if (p.includes("webhook")) out.push("webhook");
  if (p.includes("zapier")) out.push("zapier");
  return out;
}

function entitiesFor(appType: AppType): string[] {
  switch (appType) {
    case "crm":
      return ["Lead", "Property", "Deal", "Agent"];
    case "project_management":
      return ["Project", "Task", "Milestone"];
    case "inventory":
      return ["Product", "StockMovement", "Supplier"];
    case "hr_tool":
      return ["Employee", "LeaveRequest", "PerformanceReview"];
    case "ecommerce":
      return ["Product", "Order", "Customer", "Payment"];
    case "content_platform":
      return ["Event", "Attendee"];
    case "analytics":
      return ["Report", "Metric"];
    case "custom":
    default:
      return ["Item", "User"];
  }
}

export function mockIntent(prompt: string): AppIntent {
  const appType = detectAppType(prompt);
  const entities = entitiesFor(appType);
  const integrations = detectIntegrations(prompt);

  const features = [
    `Manage ${entities[0]?.toLowerCase() ?? "records"}`,
    `Track ${appType.replace(/_/g, " ")} workflow`,
  ];

  const wordCount = prompt.trim().split(/\s+/).filter(Boolean).length;
  const assumptions: string[] = [];
  if (wordCount < 10) {
    assumptions.push(
      "Prompt was brief; assumed a standard single-tenant workflow with default fields.",
    );
  }

  const firstWord = prompt.trim().split(/\s+/)[0];
  const appName =
    firstWord && /^[A-Za-z]/.test(firstWord)
      ? `${firstWord.charAt(0).toUpperCase()}${firstWord.slice(1)}App`
      : "GeneratedApp";

  return {
    appName,
    appType,
    features,
    entities,
    integrations_requested: integrations,
    assumptions,
    clarification_required: false,
  };
}

function defaultIntent(): AppIntent {
  return mockIntent("crm lead deal tracker");
}

function baseFields(): Field[] {
  return [
    { name: "id", type: "uuid", nullable: false, isRelation: false, isPrimary: true, isUnique: true },
    { name: "tenantId", type: "uuid", nullable: false, isRelation: false, isPrimary: false, isUnique: false },
    { name: "name", type: "string", nullable: false, isRelation: false, isPrimary: false, isUnique: false },
    { name: "createdAt", type: "timestamp", nullable: false, isRelation: false, isPrimary: false, isUnique: false },
  ];
}

export function mockSchema(intentJson: string): DataSchema {
  let intent: AppIntent;
  try {
    intent = JSON.parse(intentJson) as AppIntent;
    if (!Array.isArray(intent.entities) || intent.entities.length === 0) {
      intent = defaultIntent();
    }
  } catch {
    intent = defaultIntent();
  }

  const names = intent.entities;
  const root = names[0] ?? "Item";
  const rootFk = `${root.toLowerCase()}Id`;

  const entities: EntitySchema[] = names.map((name, i) => {
    const fields = baseFields();
    const relations: EntitySchema["relations"] = [];

    // CRM Deal entities carry a `status` field so deterministic workflow-stub
    // detection has something to bind a status_changed trigger to.
    if (intent.appType === "crm" && name === "Deal") {
      fields.push({
        name: "status",
        type: "string",
        nullable: false,
        isRelation: false,
        isPrimary: false,
        isUnique: false,
      });
    }

    if (i === 0) {
      // root: hasMany each child
      for (let j = 1; j < names.length; j++) {
        const child = names[j];
        if (!child) continue;
        relations.push({
          type: "hasMany",
          target: child,
          foreignKey: rootFk,
          onDelete: "cascade",
        });
      }
    } else {
      // child: belongsTo root, with FK field present
      fields.push({
        name: rootFk,
        type: "uuid",
        nullable: false,
        isRelation: true,
        isPrimary: false,
        isUnique: false,
      });
      relations.push({
        type: "belongsTo",
        target: root,
        foreignKey: rootFk,
        onDelete: "cascade",
      });
    }

    return {
      name,
      tableName: snakeCase(name),
      fields,
      relations,
    };
  });

  return entities;
}

interface SchemaPlusIntent {
  schema: DataSchema;
  integrations: string[];
}

function defaultSchemaPlusIntent(): SchemaPlusIntent {
  return { schema: mockSchema(JSON.stringify(defaultIntent())), integrations: [] };
}

const ACTION_FOR: Record<string, string> = {
  whatsapp: "send_template_message",
  slack: "send_message",
  gmail: "send_email",
  stripe: "create_customer",
  jira: "create_issue",
  google_sheets: "append_row",
  webhook: "post",
};

export function mockAppSpec(schemaPlusIntentJson: string): AppSpec {
  let parsed: SchemaPlusIntent;
  try {
    const raw = JSON.parse(schemaPlusIntentJson) as Partial<SchemaPlusIntent>;
    if (!Array.isArray(raw.schema) || raw.schema.length === 0) {
      parsed = defaultSchemaPlusIntent();
    } else {
      parsed = {
        schema: raw.schema,
        integrations: Array.isArray(raw.integrations) ? raw.integrations : [],
      };
    }
  } catch {
    parsed = defaultSchemaPlusIntent();
  }

  const { schema, integrations } = parsed;
  const pages: Page[] = [];
  const apiEndpoints: ApiEndpoint[] = [];
  const permissions: Record<string, Record<string, ("read" | "write" | "delete")[]>> = {};

  for (const entity of schema) {
    pages.push({
      name: `${entity.name} List`,
      route: `/${entity.tableName}`,
      layout: "list",
      entity: entity.name,
      components: ["table"],
    });
    pages.push({
      name: `${entity.name} Detail`,
      route: `/${entity.tableName}/:id`,
      layout: "detail",
      entity: entity.name,
      components: ["form"],
    });

    apiEndpoints.push({
      path: `/api/${entity.tableName}`,
      method: "GET",
      handler: `List ${entity.name} records`,
      entity: entity.name,
      authRequired: true,
      rateLimit: false,
    });
    apiEndpoints.push({
      path: `/api/${entity.tableName}`,
      method: "POST",
      handler: `Create a ${entity.name} record`,
      entity: entity.name,
      authRequired: true,
      rateLimit: false,
    });

    permissions[entity.name] = {
      admin: ["read", "write", "delete"],
      user: ["read"],
    };
  }

  const firstEntity = schema[0]?.name ?? "Item";

  const workflowStubs: WorkflowStub[] = integrations.map((id) => {
    const action = ACTION_FOR[id] ?? "post";
    const label = id
      .split("_")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
    return {
      name: `${label} on ${firstEntity} created`,
      integration: id,
      action,
      trigger: { entity: firstEntity, event: "created" },
      payload: { to: `${firstEntity}.tenantId` },
    };
  });

  return {
    pages,
    apiEndpoints,
    authRules: {
      roles: ["admin", "user"],
      permissions,
    },
    integrationHooks: integrations,
    workflowStubs,
  };
}

export function stripFirstField(obj: unknown): unknown {
  if (obj === null || typeof obj !== "object" || Array.isArray(obj)) return obj;
  const entries = Object.entries(obj as Record<string, unknown>);
  if (entries.length === 0) return { ...(obj as Record<string, unknown>) };
  const clone: Record<string, unknown> = {};
  for (let i = 1; i < entries.length; i++) {
    const entry = entries[i];
    if (entry) clone[entry[0]] = entry[1];
  }
  return clone;
}

export function injectBadRef(text: string): string {
  try {
    const parsed = JSON.parse(text) as { pages?: Array<{ entity?: string }> };
    if (Array.isArray(parsed.pages) && parsed.pages.length >= 1 && parsed.pages[0]) {
      parsed.pages[0].entity = "Ghost";
      return JSON.stringify(parsed);
    }
    return text;
  } catch {
    return text;
  }
}
