import { describe, it, expect } from "vitest";
import { AppSpecSchema, PageSchema } from "@/lib/types/appspec";

describe("AppSpecSchema", () => {
  const validSpec = {
    pages: [
      {
        name: "Contacts",
        route: "/contacts",
        layout: "list",
        entity: "Contact",
        components: ["table"],
      },
    ],
    apiEndpoints: [
      {
        path: "/api/contacts",
        method: "GET",
        handler: "contacts.list",
        entity: "Contact",
        authRequired: true,
        rateLimit: true,
      },
    ],
    authRules: {
      roles: ["admin", "member"],
      permissions: {
        Contact: {
          admin: ["read", "write", "delete"],
          member: ["read"],
        },
      },
    },
    integrationHooks: ["whatsapp.onMessage"],
    workflowStubs: [
      {
        name: "WhatsApp Notification",
        integration: "whatsapp",
        action: "sendMessage",
        trigger: {
          entity: "Contact",
          event: "created",
          condition: "contact.status === 'new'",
        },
        payload: {
          to: "{{contact.phone}}",
          body: "Welcome!",
        },
      },
    ],
  };

  it("parses a valid spec with one page, one endpoint, authRules, and one whatsapp workflowStub", () => {
    const result = AppSpecSchema.safeParse(validSpec);
    expect(result.success).toBe(true);
  });

  it("rejects an invalid layout value", () => {
    const result = PageSchema.safeParse({
      name: "Home",
      route: "/",
      layout: "grid",
      entity: "Post",
      components: ["card"],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a page with no components", () => {
    const result = PageSchema.safeParse({
      name: "Home",
      route: "/",
      layout: "list",
      entity: "Post",
      components: [],
    });
    expect(result.success).toBe(false);
  });

  it("rejects authRules with empty roles", () => {
    const result = AppSpecSchema.safeParse({
      ...validSpec,
      authRules: { roles: [], permissions: {} },
    });
    expect(result.success).toBe(false);
  });
});
