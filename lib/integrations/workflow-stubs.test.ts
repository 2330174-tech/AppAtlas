import { describe, it, expect } from "vitest";
import type { DataSchema } from "@/lib/types/schema";
import { buildWorkflowStubs } from "@/lib/integrations/workflow-stubs";
import { isValidAction } from "@/lib/integrations/registry";

/** Minimal DataSchema helper */
function makeSchema(entities: DataSchema): DataSchema {
  return entities;
}

const dealSchema: DataSchema = makeSchema([
  {
    name: "Deal",
    tableName: "deals",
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
        name: "status",
        type: "string",
        nullable: false,
        isRelation: false,
        isPrimary: false,
        isUnique: false,
      },
      {
        name: "name",
        type: "string",
        nullable: false,
        isRelation: false,
        isPrimary: false,
        isUnique: false,
      },
    ],
    relations: [],
  },
]);

describe("buildWorkflowStubs", () => {
  it("returns >=1 stub for whatsapp with a Deal entity that has a status field", () => {
    const stubs = buildWorkflowStubs(
      ["whatsapp"],
      dealSchema,
      "notify when a deal closes"
    );
    expect(stubs.length).toBeGreaterThanOrEqual(1);
  });

  it("returned stub has integration 'whatsapp'", () => {
    const stubs = buildWorkflowStubs(
      ["whatsapp"],
      dealSchema,
      "notify when a deal closes"
    );
    const stub = stubs[0];
    expect(stub).toBeDefined();
    expect(stub?.integration).toBe("whatsapp");
  });

  it("returned stub has trigger.entity 'Deal'", () => {
    const stubs = buildWorkflowStubs(
      ["whatsapp"],
      dealSchema,
      "notify when a deal closes"
    );
    expect(stubs[0]?.trigger.entity).toBe("Deal");
  });

  it("returned stub has a non-empty payload", () => {
    const stubs = buildWorkflowStubs(
      ["whatsapp"],
      dealSchema,
      "notify when a deal closes"
    );
    const payload = stubs[0]?.payload;
    expect(payload).toBeDefined();
    expect(Object.keys(payload ?? {}).length).toBeGreaterThanOrEqual(1);
  });

  it("each stub's action satisfies isValidAction", () => {
    const stubs = buildWorkflowStubs(
      ["whatsapp", "slack", "gmail"],
      dealSchema,
      "notify when a deal closes"
    );
    for (const stub of stubs) {
      expect(
        isValidAction(stub.integration, stub.action),
        `${stub.integration}.${stub.action} is not a valid action`
      ).toBe(true);
    }
  });

  it("detects status_changed event when prompt mentions 'closed' and entity has status field", () => {
    const stubs = buildWorkflowStubs(
      ["whatsapp"],
      dealSchema,
      "notify when a deal closes"
    );
    expect(stubs[0]?.trigger.event).toBe("status_changed");
  });

  it("uses 'created' event when no status hint in prompt", () => {
    const stubs = buildWorkflowStubs(
      ["whatsapp"],
      dealSchema,
      "send whatsapp when a deal is added"
    );
    expect(stubs[0]?.trigger.event).toBe("created");
  });

  it("uses 'created' event when entity has no status field", () => {
    const schemaNoStatus: DataSchema = [
      {
        name: "Order",
        tableName: "orders",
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
            name: "total",
            type: "number",
            nullable: false,
            isRelation: false,
            isPrimary: false,
            isUnique: false,
          },
        ],
        relations: [],
      },
    ];
    const stubs = buildWorkflowStubs(
      ["slack"],
      schemaNoStatus,
      "notify when order closes"
    );
    expect(stubs[0]?.trigger.event).toBe("created");
  });

  it("returns empty array for unknown integration words", () => {
    const stubs = buildWorkflowStubs(
      ["fax_machine", "carrier_pigeon"],
      dealSchema,
      "notify via fax"
    );
    expect(stubs).toHaveLength(0);
  });

  it("returns empty array when schema is empty", () => {
    const stubs = buildWorkflowStubs(["slack"], [], "send slack message");
    expect(stubs).toHaveLength(0);
  });

  it("resolves alias 'email' to gmail stub", () => {
    const stubs = buildWorkflowStubs(
      ["email"],
      dealSchema,
      "send email when deal created"
    );
    expect(stubs[0]?.integration).toBe("gmail");
  });

  it("payload values are in EntityName.fieldName format", () => {
    const stubs = buildWorkflowStubs(
      ["whatsapp"],
      dealSchema,
      "notify when a deal closes"
    );
    const payload = stubs[0]?.payload ?? {};
    for (const value of Object.values(payload)) {
      expect(value).toMatch(/^Deal\./);
    }
  });

  it("handles multiple integration requests in one call", () => {
    const stubs = buildWorkflowStubs(
      ["slack", "whatsapp", "email"],
      dealSchema,
      "notify via slack whatsapp and email when deal approved"
    );
    const integrationIds = stubs.map((s) => s.integration);
    expect(integrationIds).toContain("slack");
    expect(integrationIds).toContain("whatsapp");
    expect(integrationIds).toContain("gmail");
    expect(stubs).toHaveLength(3);
  });
});
