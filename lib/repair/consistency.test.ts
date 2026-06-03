import { describe, it, expect } from "vitest";
import {
  consistencyRepair,
  consistencyRepairSchema,
} from "@/lib/repair/consistency";
import { getRegistry } from "@/lib/integrations/registry";
import type { DataSchema } from "@/lib/types/schema";
import type { AppSpec } from "@/lib/types/appspec";

const leadSchema: DataSchema = [
  {
    name: "Lead",
    tableName: "lead",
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

function baseSpec(overrides: Partial<AppSpec>): AppSpec {
  return {
    pages: [],
    apiEndpoints: [],
    authRules: { roles: ["admin"], permissions: {} },
    integrationHooks: [],
    workflowStubs: [],
    ...overrides,
  };
}

describe("consistencyRepair (appspec)", () => {
  it("synthesizes an API endpoint for a page without one", () => {
    const spec = baseSpec({
      pages: [
        {
          name: "Leads",
          route: "/leads",
          layout: "list",
          entity: "Lead",
          components: ["table"],
        },
      ],
      apiEndpoints: [],
    });

    const result = consistencyRepair(spec, leadSchema, getRegistry());
    expect(result.changed).toBe(true);
    const out = result.spec as AppSpec;
    const ep = out.apiEndpoints.find((e) => e.entity === "Lead");
    expect(ep).toBeDefined();
    expect(ep?.path).toBe("/api/lead");
  });

  it("filters integrationHooks down to registered ids", () => {
    const spec = baseSpec({ integrationHooks: ["myspace", "slack"] });
    const result = consistencyRepair(spec, leadSchema, getRegistry());
    const out = result.spec as AppSpec;
    expect(out.integrationHooks).toEqual(["slack"]);
    expect(result.changed).toBe(true);
  });

  it("returns unchanged when spec fails schema parse", () => {
    const result = consistencyRepair({ not: "a spec" }, leadSchema, getRegistry());
    expect(result.changed).toBe(false);
  });
});

describe("consistencyRepairSchema", () => {
  it("adds a reciprocal hasMany when B lacks one for A.belongsTo(B)", () => {
    const schema: DataSchema = [
      {
        name: "Order",
        tableName: "order",
        fields: [
          {
            name: "id",
            type: "uuid",
            nullable: false,
            isRelation: false,
            isPrimary: true,
            isUnique: true,
          },
        ],
        relations: [
          {
            type: "belongsTo",
            target: "Customer",
            foreignKey: "customerId",
            onDelete: "cascade",
          },
        ],
      },
      {
        name: "Customer",
        tableName: "customer",
        fields: [
          {
            name: "id",
            type: "uuid",
            nullable: false,
            isRelation: false,
            isPrimary: true,
            isUnique: true,
          },
        ],
        relations: [],
      },
    ];

    const result = consistencyRepairSchema(schema);
    expect(result.changed).toBe(true);
    const out = result.schema as DataSchema;
    const customer = out.find((e) => e.name === "Customer");
    const back = customer?.relations.find(
      (r) => r.type === "hasMany" && r.target === "Order",
    );
    expect(back).toBeDefined();
    expect(back?.foreignKey).toBe("customerId");
  });

  it("drops relations whose target does not resolve", () => {
    const schema: DataSchema = [
      {
        name: "Order",
        tableName: "order",
        fields: [
          {
            name: "id",
            type: "uuid",
            nullable: false,
            isRelation: false,
            isPrimary: true,
            isUnique: true,
          },
        ],
        relations: [
          {
            type: "belongsTo",
            target: "Ghost",
            foreignKey: "ghostId",
            onDelete: "cascade",
          },
        ],
      },
    ];
    const result = consistencyRepairSchema(schema);
    expect(result.changed).toBe(true);
    const out = result.schema as DataSchema;
    expect(out[0]?.relations).toHaveLength(0);
  });
});
