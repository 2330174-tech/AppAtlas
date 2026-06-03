import { describe, it, expect } from "vitest";
import { validateAppSpec } from "@/lib/validation";
import { getRegistry } from "@/lib/integrations/registry";
import type { DataSchema } from "@/lib/types/schema";
import type { AppSpec } from "@/lib/types/appspec";

const schema: DataSchema = [
  {
    name: "Lead",
    tableName: "leads",
    fields: [
      {
        name: "id",
        type: "uuid",
        nullable: false,
        isRelation: false,
        isPrimary: true,
        isUnique: true,
      },
      {
        name: "tenantId",
        type: "uuid",
        nullable: false,
        isRelation: false,
        isPrimary: false,
        isUnique: false,
      },
    ],
    relations: [],
  },
];

function baseSpec(): AppSpec {
  return {
    pages: [
      {
        name: "Leads",
        route: "/leads",
        layout: "list",
        entity: "Lead",
        components: ["table"],
      },
    ],
    apiEndpoints: [
      {
        path: "/api/leads",
        method: "GET",
        handler: "listLeads",
        entity: "Lead",
        authRequired: true,
        rateLimit: false,
      },
    ],
    authRules: {
      roles: ["admin"],
      permissions: { Lead: { admin: ["read"] } },
    },
    integrationHooks: ["slack"],
    workflowStubs: [],
  };
}

describe("validateAppSpec", () => {
  it("returns valid for a coherent base spec", () => {
    const result = validateAppSpec(baseSpec(), schema, getRegistry());
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("flags a page with unresolved entity and no API", () => {
    const spec = baseSpec();
    spec.pages.push({
      name: "Deals",
      route: "/deals",
      layout: "list",
      entity: "Deal",
      components: ["table"],
    });
    const result = validateAppSpec(spec, schema, getRegistry());
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "page_without_api")).toBe(true);
    expect(result.errors.some((e) => e.code === "page_entity_unresolved")).toBe(true);
  });

  it("flags an unregistered integration hook", () => {
    const spec = baseSpec();
    spec.integrationHooks = ["myspace"];
    const result = validateAppSpec(spec, schema, getRegistry());
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "hook_unregistered_integration")).toBe(true);
  });

  it("flags an unknown auth role", () => {
    const spec = baseSpec();
    spec.authRules.permissions = { Lead: { superuser: ["read"] } };
    const result = validateAppSpec(spec, schema, getRegistry());
    expect(result.errors.some((e) => e.code === "auth_unknown_role")).toBe(true);
  });

  it("flags an invalid workflow action for a registered integration", () => {
    const spec = baseSpec();
    spec.workflowStubs = [
      {
        name: "Notify",
        integration: "slack",
        action: "not_a_real_action",
        trigger: { entity: "Lead", event: "created" },
        payload: { text: "hi" },
      },
    ];
    const result = validateAppSpec(spec, schema, getRegistry());
    expect(result.errors.some((e) => e.code === "workflow_invalid_action")).toBe(true);
  });

  it("never throws on garbage input", () => {
    expect(() => validateAppSpec("not an object", [], getRegistry())).not.toThrow();
    const result = validateAppSpec("not an object", [], getRegistry());
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });
});
