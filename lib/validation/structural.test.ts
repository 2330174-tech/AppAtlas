import { describe, it, expect } from "vitest";
import { validateIntent, validateSchema } from "@/lib/validation";
import type { DataSchema } from "@/lib/types/schema";

describe("validateIntent", () => {
  it("returns schema errors for an invalid intent", () => {
    const result = validateIntent({ appName: "" });
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0]?.code).toBe("schema");
  });

  it("returns ok for a valid intent", () => {
    const result = validateIntent({
      appName: "My CRM",
      appType: "crm",
      features: [],
      entities: ["Lead"],
      integrations_requested: [],
      assumptions: [],
    });
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });
});

describe("validateSchema", () => {
  it("flags an entity missing a tenantId field", () => {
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
        ],
        relations: [],
      },
    ];
    const result = validateSchema(schema);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "missing_tenant_id")).toBe(true);
  });

  it("returns valid for a single entity with id + tenantId and no relations", () => {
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
    const result = validateSchema(schema);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("flags an unresolved relation target", () => {
    const schema: DataSchema = [
      {
        name: "Lead",
        tableName: "leads",
        fields: [
          {
            name: "tenantId",
            type: "uuid",
            nullable: false,
            isRelation: false,
            isPrimary: false,
            isUnique: false,
          },
        ],
        relations: [
          { type: "belongsTo", target: "Ghost", foreignKey: "ghostId", onDelete: "cascade" },
        ],
      },
    ];
    const result = validateSchema(schema);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === "relation_unresolved")).toBe(true);
  });

  it("flags an asymmetric relation and accepts a symmetric one", () => {
    const tenantField = {
      name: "tenantId",
      type: "uuid",
      nullable: false,
      isRelation: false,
      isPrimary: false,
      isUnique: false,
    };
    const asymmetric: DataSchema = [
      {
        name: "Lead",
        tableName: "leads",
        fields: [tenantField],
        relations: [
          { type: "belongsTo", target: "Account", foreignKey: "accountId", onDelete: "cascade" },
        ],
      },
      {
        name: "Account",
        tableName: "accounts",
        fields: [tenantField],
        relations: [],
      },
    ];
    const aResult = validateSchema(asymmetric);
    expect(aResult.errors.some((e) => e.code === "relation_asymmetric")).toBe(true);

    const symmetric: DataSchema = [
      {
        name: "Lead",
        tableName: "leads",
        fields: [tenantField],
        relations: [
          { type: "belongsTo", target: "Account", foreignKey: "accountId", onDelete: "cascade" },
        ],
      },
      {
        name: "Account",
        tableName: "accounts",
        fields: [tenantField],
        relations: [
          { type: "hasMany", target: "Lead", foreignKey: "accountId", onDelete: "cascade" },
        ],
      },
    ];
    const sResult = validateSchema(symmetric);
    expect(sResult.valid).toBe(true);
  });

  it("never throws on garbage input", () => {
    expect(() => validateSchema(null)).not.toThrow();
    const result = validateSchema(null);
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });
});
