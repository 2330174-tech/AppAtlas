import { describe, it, expect } from "vitest";
import { repairStage } from "@/lib/repair/repair";
import { RepairLogger } from "@/lib/repair/log";
import { validateAppSpec } from "@/lib/validation";
import { getRegistry } from "@/lib/integrations/registry";
import type { DataSchema } from "@/lib/types/schema";
import type { AppSpec } from "@/lib/types/appspec";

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

describe("repairStage", () => {
  it("repairs a broken appspec (page without api) via consistency", () => {
    const broken: AppSpec = {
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
      authRules: { roles: ["admin"], permissions: {} },
      integrationHooks: [],
      workflowStubs: [],
    };
    const raw = JSON.stringify(broken);
    const logger = new RepairLogger();

    const result = repairStage({
      stage: "appspec",
      raw,
      schema,
      registry: getRegistry(),
      logger,
    });

    expect(result.outcome).toBe("repaired");
    expect(validateAppSpec(result.value, schema, getRegistry()).valid).toBe(
      true,
    );
    expect(logger.entries().length).toBeGreaterThan(0);

    const strategies = logger.entries().map((e) => e.strategy);
    // `raw` is clean JSON that parses directly, so structuralRepair never runs:
    // no structural entry should be logged. Only the consistency fix is recorded.
    expect(strategies).not.toContain("structural");
    expect(strategies).toContain("consistency");
  });

  it("handles a truncated JSON string for intent without throwing", () => {
    const raw = '{"appName":"X","appType":"crm","features":["a"';
    const logger = new RepairLogger();

    const run = () =>
      repairStage({
        stage: "intent",
        raw,
        logger,
      });
    expect(run).not.toThrow();
    const result = run();
    expect(["repaired", "escalated", "failed"]).toContain(result.outcome);

    const structuralEntries = logger
      .entries()
      .filter((e) => e.strategy === "structural");
    expect(structuralEntries.length).toBeGreaterThan(0);
  });

  it("returns repaired with no log entry when input is already valid", () => {
    const validSpec: AppSpec = {
      pages: [],
      apiEndpoints: [],
      authRules: { roles: ["admin"], permissions: {} },
      integrationHooks: [],
      workflowStubs: [],
    };
    const logger = new RepairLogger();
    const result = repairStage({
      stage: "appspec",
      raw: validSpec, // already an object, already valid
      schema,
      registry: getRegistry(),
      logger,
    });
    expect(result.outcome).toBe("repaired");
    expect(logger.entries()).toHaveLength(0);
  });

  it("logs NO structural entry when the raw string is already clean, valid JSON", () => {
    // A string that JSON.parse handles directly (nothing malformed) and that is
    // valid for the appspec stage. structuralRepair never runs, so the audit
    // trail must contain no `structural` entry (honest trail: nothing repaired).
    const validSpec: AppSpec = {
      pages: [],
      apiEndpoints: [],
      authRules: { roles: ["admin"], permissions: {} },
      integrationHooks: [],
      workflowStubs: [],
    };
    const raw = JSON.stringify(validSpec);
    const logger = new RepairLogger();

    const result = repairStage({
      stage: "appspec",
      raw,
      schema,
      registry: getRegistry(),
      logger,
    });

    expect(result.outcome).toBe("repaired");
    const strategies = logger.entries().map((e) => e.strategy);
    expect(strategies).not.toContain("structural");
    expect(logger.entries()).toHaveLength(0);
  });

  it("logs a `failed` entry when a strategy is invoked but makes no change", () => {
    // `features` is present but the wrong type, so the validator reports a
    // `schema` error at path "features". fieldRepair is invoked for that code but
    // finds the key already present -> changed:false. The attempt must still be
    // recorded, with outcome "failed".
    const logger = new RepairLogger();
    const result = repairStage({
      stage: "intent",
      raw: { appName: "X", appType: "crm", features: "not-an-array" },
      logger,
    });

    expect(result.outcome).toBe("escalated");

    const fieldFailures = logger
      .entries()
      .filter((e) => e.strategy === "field" && e.outcome === "failed");
    expect(fieldFailures.length).toBeGreaterThan(0);
    expect(fieldFailures[0]?.detail).toContain("no applicable default");
  });

  it("escalates when targeted repair cannot fix everything", () => {
    // Page referencing an entity not in the schema and not fixable by consistency
    // alone in a way that yields validity (entity dropped -> page dropped -> valid).
    // Use an unregistered hook plus an unresolved workflow entity with empty schema
    // path is covered elsewhere; here force an escalation via a totally unknown
    // appType for intent that field repair can't satisfy.
    const logger = new RepairLogger();
    const result = repairStage({
      stage: "intent",
      raw: { appName: "X", appType: "not_a_real_type", features: [] },
      logger,
    });
    expect(result.outcome).toBe("escalated");
    expect(result.remainingErrors).toBeDefined();
    const strategies = logger.entries().map((e) => e.strategy);
    expect(strategies).toContain("escalation");
  });
});
