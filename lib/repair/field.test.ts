import { describe, it, expect } from "vitest";
import { fieldRepair } from "@/lib/repair/field";
import type { DataSchema } from "@/lib/types/schema";

describe("fieldRepair", () => {
  it("adds a tenantId field to the named entity for missing_tenant_id", () => {
    const schema: DataSchema = [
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
        ],
        relations: [],
      },
    ];

    const result = fieldRepair(schema, "missing_tenant_id", "Lead", {
      entity: "Lead",
    });
    expect(result.changed).toBe(true);

    const out = result.obj as DataSchema;
    const lead = out.find((e) => e.name === "Lead");
    const tenant = lead?.fields.find((f) => f.name === "tenantId");
    expect(tenant).toEqual({
      name: "tenantId",
      type: "uuid",
      nullable: false,
      isRelation: false,
      isPrimary: false,
      isUnique: false,
    });
    // input must not be mutated
    expect(schema[0]?.fields).toHaveLength(1);
  });

  it("does not duplicate an existing tenantId", () => {
    const schema: DataSchema = [
      {
        name: "Lead",
        tableName: "lead",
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
        relations: [],
      },
    ];
    const result = fieldRepair(schema, "missing_tenant_id", "Lead", {
      entity: "Lead",
    });
    expect(result.changed).toBe(false);
  });

  it("returns unchanged for non-object input", () => {
    const result = fieldRepair("nope", "missing_field", "a.b");
    expect(result.changed).toBe(false);
    expect(result.obj).toBe("nope");
  });

  it("sets an array default for a known array field via missing_field", () => {
    const result = fieldRepair({}, "missing_field", "features");
    expect(result.changed).toBe(true);
    expect((result.obj as Record<string, unknown>).features).toEqual([]);
  });

  it("sets a boolean default for a known boolean field", () => {
    const result = fieldRepair({}, "missing_field", "authRequired");
    expect(result.changed).toBe(true);
    expect((result.obj as Record<string, unknown>).authRequired).toBe(false);
  });

  it("sets a boolean default at a nested path when the parent exists", () => {
    const result = fieldRepair({ page: {} }, "missing_field", "page.authRequired");
    expect(result.changed).toBe(true);
    const out = result.obj as { page: Record<string, unknown> };
    expect(out.page.authRequired).toBe(false);
  });

  it("writes a nested default at the correct array path (pages.0.name)", () => {
    const input = {
      pages: [{ route: "/x", layout: "list", entity: "E", components: ["table"] }],
    };
    const result = fieldRepair(input, "schema", "pages.0.name");
    expect(result.changed).toBe(true);
    const out = result.obj as { pages: Array<Record<string, unknown>> };
    expect(out.pages[0]?.name).toBe("");
    // root untouched
    expect((result.obj as Record<string, unknown>).name).toBeUndefined();
  });

  it("no-ops when a parent along a nested path is missing", () => {
    const result = fieldRepair({}, "schema", "pages.0.name");
    expect(result.changed).toBe(false);
  });
});
