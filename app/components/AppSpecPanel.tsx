"use client";

import { useState } from "react";
import type { AppSpec, DataSchema, SchemaField } from "./types";
import { Badge } from "./ui";

interface AppSpecPanelProps {
  appSpec: AppSpec | null;
  schema: DataSchema | null;
}

function Section({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="flex scroll-mt-24 flex-col gap-2">
      <h3 className="text-sm font-semibold text-emerald-400">
        {title}
        {count !== undefined && (
          <span className="ml-2 text-xs font-normal text-zinc-500">({count})</span>
        )}
      </h3>
      {children}
    </section>
  );
}

function fieldBadges(f: SchemaField): React.ReactNode {
  return (
    <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
      {f.isPrimary && <Badge tone="amber">PK</Badge>}
      {f.isUnique && <Badge tone="blue">unique</Badge>}
      {f.nullable && <Badge tone="zinc">nullable</Badge>}
      {f.isRelation && <Badge tone="purple">relation</Badge>}
    </span>
  );
}

const TH =
  "sticky top-0 z-10 bg-zinc-900 border-b border-zinc-800 px-3 py-2 text-left text-xs font-medium text-zinc-400";
const TD = "border-b border-zinc-900 px-3 py-2 text-xs text-zinc-200 align-top";
const TR = "odd:bg-zinc-900/40 hover:bg-zinc-800/40";

function TableShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="max-h-[420px] overflow-auto rounded-md border border-zinc-800">
      <table className="w-full border-collapse">{children}</table>
    </div>
  );
}

interface NavItem {
  id: string;
  label: string;
  show: boolean;
}

export default function AppSpecPanel({ appSpec, schema }: AppSpecPanelProps) {
  const [copied, setCopied] = useState(false);

  if (appSpec === null && schema === null) {
    return (
      <div className="flex min-h-[200px] items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-zinc-900/30 p-8">
        <p className="text-sm text-zinc-500">
          No spec yet — submit a prompt to generate one.
        </p>
      </div>
    );
  }

  const roles = appSpec?.authRules.roles ?? [];
  const permissions = appSpec?.authRules.permissions ?? {};
  const permEntities = Object.keys(permissions);

  const navItems: NavItem[] = [
    { id: "entities", label: "Entities", show: (schema?.length ?? 0) > 0 },
    { id: "pages", label: "Pages", show: (appSpec?.pages.length ?? 0) > 0 },
    { id: "apis", label: "APIs", show: (appSpec?.apiEndpoints.length ?? 0) > 0 },
    { id: "auth", label: "Auth", show: roles.length > 0 || permEntities.length > 0 },
    {
      id: "hooks",
      label: "Hooks",
      show: (appSpec?.integrationHooks.length ?? 0) > 0,
    },
    {
      id: "workflows",
      label: "Workflows",
      show: (appSpec?.workflowStubs.length ?? 0) > 0,
    },
  ];

  function handleCopy(): void {
    const json = JSON.stringify({ schema, appSpec }, null, 2);
    void navigator.clipboard.writeText(json).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  function handleDownload(): void {
    const json = JSON.stringify({ schema, appSpec }, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "appspec.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col">
      {/* Sticky panel header with title, actions, and sub-nav */}
      <div className="sticky top-0 z-20 -mx-4 mb-4 border-b border-zinc-800 bg-zinc-950/90 px-4 pb-3 pt-1 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-zinc-200">Generated AppSpec</h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="rounded-md border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300 hover:border-emerald-600 hover:text-emerald-400"
            >
              {copied ? "Copied" : "Copy JSON"}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="rounded-md border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300 hover:border-emerald-600 hover:text-emerald-400"
            >
              Download JSON
            </button>
          </div>
        </div>
        <nav className="mt-2 flex flex-wrap gap-1.5">
          {navItems
            .filter((n) => n.show)
            .map((n) => (
              <a
                key={n.id}
                href={`#${n.id}`}
                className="rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-xs text-zinc-400 hover:border-emerald-600 hover:text-emerald-400"
              >
                {n.label}
              </a>
            ))}
        </nav>
      </div>

      <div className="flex flex-col gap-6">
        {/* Entities & fields */}
        {schema !== null && schema.length > 0 && (
          <Section id="entities" title="Entities & Fields" count={schema.length}>
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {schema.map((entity) => (
                <div
                  key={entity.name}
                  className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3"
                >
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-zinc-100">
                      {entity.name}
                    </span>
                    <span className="flex items-baseline gap-2">
                      <span className="text-[10px] uppercase tracking-wide text-zinc-500">
                        {entity.fields.length} fields
                      </span>
                      <span className="font-mono text-xs text-zinc-500">
                        {entity.tableName}
                      </span>
                    </span>
                  </div>
                  <ul className="flex flex-col gap-1">
                    {entity.fields.map((f) => (
                      <li key={f.name} className="text-xs text-zinc-300">
                        <span className="font-mono text-zinc-100">{f.name}</span>
                        <span className="font-mono text-zinc-500"> : {f.type}</span>
                        {fieldBadges(f)}
                      </li>
                    ))}
                  </ul>
                  {entity.relations.length > 0 && (
                    <ul className="mt-2 flex flex-col gap-0.5 border-t border-zinc-800 pt-2">
                      {entity.relations.map((r, i) => (
                        <li key={`${r.target}-${i}`} className="text-xs text-zinc-400">
                          <span className="text-purple-300">{r.type}</span> {r.target}{" "}
                          <span className="font-mono text-zinc-500">
                            ({r.foreignKey})
                          </span>
                          <span className="text-zinc-600"> · onDelete {r.onDelete}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </Section>
        )}

        {appSpec !== null && (
          <>
            {/* Pages */}
            {appSpec.pages.length > 0 && (
              <Section id="pages" title="Pages" count={appSpec.pages.length}>
                <TableShell>
                  <thead>
                    <tr>
                      <th className={TH}>Name</th>
                      <th className={TH}>Route</th>
                      <th className={TH}>Layout</th>
                      <th className={TH}>Entity</th>
                      <th className={TH}>Components</th>
                    </tr>
                  </thead>
                  <tbody>
                    {appSpec.pages.map((p) => (
                      <tr key={`${p.name}-${p.route}`} className={TR}>
                        <td className={TD}>{p.name}</td>
                        <td className={`${TD} font-mono`}>{p.route}</td>
                        <td className={TD}>{p.layout}</td>
                        <td className={TD}>{p.entity}</td>
                        <td className={TD}>
                          <span className="flex flex-wrap gap-1">
                            {p.components.map((c) => (
                              <Badge key={c}>{c}</Badge>
                            ))}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
              </Section>
            )}

            {/* API endpoints */}
            {appSpec.apiEndpoints.length > 0 && (
              <Section id="apis" title="API Endpoints" count={appSpec.apiEndpoints.length}>
                <TableShell>
                  <thead>
                    <tr>
                      <th className={TH}>Method</th>
                      <th className={TH}>Path</th>
                      <th className={TH}>Entity</th>
                      <th className={TH}>Auth</th>
                      <th className={TH}>Rate limit</th>
                      <th className={TH}>Handler</th>
                    </tr>
                  </thead>
                  <tbody>
                    {appSpec.apiEndpoints.map((e) => (
                      <tr key={`${e.method}-${e.path}`} className={TR}>
                        <td className={TD}>
                          <Badge tone="blue">{e.method}</Badge>
                        </td>
                        <td className={`${TD} font-mono`}>{e.path}</td>
                        <td className={TD}>{e.entity}</td>
                        <td className={TD}>
                          {e.authRequired ? (
                            <Badge tone="emerald">required</Badge>
                          ) : (
                            <Badge>public</Badge>
                          )}
                        </td>
                        <td className={TD}>
                          {e.rateLimit ? (
                            <Badge tone="amber">yes</Badge>
                          ) : (
                            <Badge>no</Badge>
                          )}
                        </td>
                        <td className={`${TD} font-mono text-zinc-400`}>{e.handler}</td>
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
              </Section>
            )}

            {/* Auth rules */}
            {(roles.length > 0 || permEntities.length > 0) && (
              <Section id="auth" title="Auth Rules">
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-xs text-zinc-400">Roles:</span>
                    {roles.map((r) => (
                      <Badge key={r} tone="emerald">
                        {r}
                      </Badge>
                    ))}
                  </div>
                  {permEntities.length > 0 && (
                    <TableShell>
                      <thead>
                        <tr>
                          <th className={TH}>Entity</th>
                          {roles.map((r) => (
                            <th key={r} className={TH}>
                              {r}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {permEntities.map((entity) => {
                          const byRole = permissions[entity] ?? {};
                          return (
                            <tr key={entity} className={TR}>
                              <td className={`${TD} font-medium`}>{entity}</td>
                              {roles.map((role) => {
                                const perms = byRole[role] ?? [];
                                return (
                                  <td key={role} className={TD}>
                                    {perms.length === 0 ? (
                                      <span className="text-zinc-600">—</span>
                                    ) : (
                                      <span className="flex flex-wrap gap-1">
                                        {perms.map((p) => (
                                          <Badge
                                            key={p}
                                            tone={
                                              p === "delete"
                                                ? "amber"
                                                : p === "write"
                                                  ? "blue"
                                                  : "zinc"
                                            }
                                          >
                                            {p}
                                          </Badge>
                                        ))}
                                      </span>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </TableShell>
                  )}
                </div>
              </Section>
            )}

            {/* Integration hooks */}
            {appSpec.integrationHooks.length > 0 && (
              <Section
                id="hooks"
                title="Integration Hooks"
                count={appSpec.integrationHooks.length}
              >
                <div className="flex flex-wrap gap-1">
                  {appSpec.integrationHooks.map((h) => (
                    <Badge key={h} tone="purple">
                      {h}
                    </Badge>
                  ))}
                </div>
              </Section>
            )}

            {/* Workflow stubs */}
            {appSpec.workflowStubs.length > 0 && (
              <Section
                id="workflows"
                title="Workflow Stubs"
                count={appSpec.workflowStubs.length}
              >
                <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                  {appSpec.workflowStubs.map((w) => (
                    <div
                      key={w.name}
                      className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3"
                    >
                      <p className="text-sm font-semibold text-zinc-100">{w.name}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-mono text-zinc-300">
                          {w.trigger.entity}
                        </span>
                        <Badge tone="amber">{w.trigger.event}</Badge>
                        {w.trigger.condition !== undefined &&
                          w.trigger.condition.length > 0 && (
                            <span className="italic text-zinc-500">
                              if {w.trigger.condition}
                            </span>
                          )}
                      </div>
                      <p className="mt-2 text-sm">
                        <span className="font-mono text-purple-300">
                          {w.integration}
                        </span>
                        <span className="text-zinc-500"> → </span>
                        <span className="font-mono text-emerald-300">{w.action}</span>
                      </p>
                      {Object.keys(w.payload).length > 0 && (
                        <div className="mt-2 rounded-md border border-zinc-800 bg-zinc-950/40 p-2">
                          <p className="mb-1 text-[10px] uppercase tracking-wide text-zinc-500">
                            payload
                          </p>
                          <ul className="flex flex-col gap-0.5">
                            {Object.entries(w.payload).map(([k, v]) => (
                              <li key={k} className="text-xs">
                                <span className="font-mono text-zinc-300">{k}</span>
                                <span className="text-zinc-500"> → </span>
                                <span className="font-mono text-zinc-400">{v}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </Section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
