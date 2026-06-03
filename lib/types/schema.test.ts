import { describe, it, expect } from "vitest";
import { EntitySchemaSchema, DataSchemaSchema, RelationSchema } from "@/lib/types/schema";

describe("EntitySchemaSchema", () => {
  const validEntity = {
    name: "Contact",
    tableName: "contacts",
    fields: [
      { name: "id", type: "uuid", nullable: false, isRelation: false, isPrimary: true, isUnique: true },
      { name: "tenantId", type: "uuid", nullable: false, isRelation: true, isPrimary: false, isUnique: false },
    ],
    relations: [
      {
        type: "belongsTo",
        target: "Tenant",
        foreignKey: "tenantId",
        onDelete: "cascade",
      },
    ],
  };

  it("parses a valid entity with id, tenantId fields and one belongsTo relation", () => {
    const result = EntitySchemaSchema.safeParse(validEntity);
    expect(result.success).toBe(true);
  });

  it("rejects a bad relation type", () => {
    const result = EntitySchemaSchema.safeParse({
      ...validEntity,
      relations: [
        { type: "manyToMany", target: "Tag", foreignKey: "tagId", onDelete: "cascade" },
      ],
    });
    expect(result.success).toBe(false);
  });

  it("rejects tableName that is not snake_case", () => {
    const result = EntitySchemaSchema.safeParse({
      ...validEntity,
      tableName: "MyContacts",
    });
    expect(result.success).toBe(false);
  });

  it("rejects entity with no fields", () => {
    const result = EntitySchemaSchema.safeParse({ ...validEntity, fields: [] });
    expect(result.success).toBe(false);
  });
});

describe("DataSchemaSchema", () => {
  it("accepts an array of entities", () => {
    const entities = [
      {
        name: "Contact",
        tableName: "contacts",
        fields: [
          { name: "id", type: "uuid", nullable: false, isRelation: false, isPrimary: true, isUnique: true },
        ],
        relations: [],
      },
      {
        name: "Deal",
        tableName: "deals",
        fields: [
          { name: "id", type: "uuid", nullable: false, isRelation: false, isPrimary: true, isUnique: true },
        ],
        relations: [],
      },
    ];
    const result = DataSchemaSchema.safeParse(entities);
    expect(result.success).toBe(true);
  });

  it("accepts an empty array", () => {
    const result = DataSchemaSchema.safeParse([]);
    expect(result.success).toBe(true);
  });
});
