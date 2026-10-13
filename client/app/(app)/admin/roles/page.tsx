"use client";

import { useMemo, useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, Table, Tabs, Td, Textarea, cn, formatDate, labelize } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import { SCOPE_TYPES, refName, type Binding, type Client, type Project, type Role, type User, type Workspace } from "@/lib/types";

type Permission = { code: string; sensitivity: "public" | "internal" | "confidential" | "restricted" };
type FieldPolicy = { _id: string; orgId?: string | null; resource: string; field: string; sensitivity: string; requiredPermission: string };
type SodRule = { _id: string; orgId?: string | null; name: string; roleA: string; roleB: string; scope: string; action: string; isActive: boolean };
type Explain = {
  userStatus: string;
  permission: string;
  allowed: boolean;
  grants: { bindingId: string; role: string; scopeType: string; scopeId: string; conditions: string[]; pendingItemConditions?: string[] }[];
};

const sensitivityTone: Record<string, string> = { public: "gray", internal: "blue", confidential: "amber", restricted: "red" };

function friendly(error: string | null) {
  if (!error) return null;
  return /permission|forbidden/i.test(error) ? "You don't have access to this section." : error;
}

export default function RolesPage() {
  const [tab, setTab] = useState("roles");
  return (
    <div>
      <PageHeader title="Roles & access" description="Manage roles, grants and access policies for your organization." />
      <Tabs
        tabs={[
          { value: "roles", label: "Roles" },
          { value: "bindings", label: "Role bindings" },
          { value: "explain", label: "Explain access" },
          { value: "policies", label: "Policies" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "roles" && <RolesTab />}
      {tab === "bindings" && <BindingsTab />}
      {tab === "explain" && <ExplainTab />}
      {tab === "policies" && <PoliciesTab />}
    </div>
  );
}

function usePermissions() {
  return useApi<Permission[]>("/admin/permissions");
}

function useUsers() {
  return useApi<Paged<User>>("/users", { limit: 100 });
}

function RolesTab() {
  const { can } = useAuth();
  const { data, error, loading, reload } = useApi<Role[]>("/admin/roles");
  const permissions = usePermissions();
  const [detail, setDetail] = useState<Role | null>(null);
  const [creating, setCreating] = useState(false);
  const action = useAction();
  const manage = can("role.manage");

  const act = (fn: () => Promise<unknown>) =>
    action.run(async () => {
      await fn();
      await reload();
    });

  return (
    <div className="space-y-4">
      {manage && (
        <div className="flex justify-end">
          <Button onClick={() => setCreating(true)}>New custom role</Button>
        </div>
      )}
      <ErrorText error={action.error} />
      <ErrorText error={friendly(error)} />
      {loading && !data ? (
        <Spinner />
      ) : data ? (
        <Table head={["Code", "Name", "Tier", "Kind", "Audience", "Status", "Permissions", ""]} empty={data.length === 0}>
          {data.map((r) => (
            <tr key={r._id} className="cursor-pointer hover:bg-surface-2/50" onClick={() => setDetail(r)}>
              <Td className="font-mono text-xs font-medium">{r.code}</Td>
              <Td className="font-medium">{r.name}</Td>
              <Td>
                <Badge tone="gray">{r.tier}</Badge>
              </Td>
              <Td>
                <Badge tone={r.isSystem ? "gray" : "blue"}>{r.isSystem ? "System" : "Custom"}</Badge>
              </Td>
              <Td>{r.isExternal ? <Badge tone="amber">External</Badge> : <span className="text-muted">Internal</span>}</Td>
              <Td>
                <Badge tone={r.status === "active" ? "green" : r.status === "pending_approval" ? "amber" : "gray"}>{r.status}</Badge>
              </Td>
              <Td className="tabular-nums">{r.permissions.length}</Td>
              <Td className="text-right whitespace-nowrap">
                {manage && !r.isSystem && (
                  <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                    {r.status === "pending_approval" && (
                      <Button size="sm" disabled={action.busy} onClick={() => act(() => api(`/admin/roles/${r._id}/approve`, { method: "POST" }))}>
                        Approve
                      </Button>
                    )}
                    {r.status !== "retired" && (
                      <Button size="sm" variant="ghost" className="text-danger" disabled={action.busy} onClick={() => confirm(`Retire role ${r.code}?`) && act(() => api(`/admin/roles/${r._id}`, { method: "DELETE" }))}>
                        Retire
                      </Button>
                    )}
                  </div>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      ) : null}
      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? `${detail.code} · ${detail.name}` : ""} wide>
        {detail && (
          <div className="space-y-3">
            {detail.description && <p className="text-muted">{detail.description}</p>}
            <div className="flex flex-wrap gap-2">
              <Badge tone="gray">{detail.tier}</Badge>
              <Badge tone={detail.isSystem ? "gray" : "blue"}>{detail.isSystem ? "System" : "Custom"}</Badge>
              {detail.isExternal && <Badge tone="amber">External</Badge>}
              {(detail.projectTypes ?? []).map((t) => (
                <Badge key={t} tone="blue">
                  {t}
                </Badge>
              ))}
            </div>
            <div className="max-h-[50vh] divide-y overflow-y-auto rounded-md border">
              {detail.permissions.map((p) => {
                const sensitivity = permissions.data?.find((x) => x.code === p.code)?.sensitivity;
                return (
                  <div key={p.code} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span className="font-mono text-xs">{p.code}</span>
                    <div className="flex flex-wrap gap-1">
                      {(p.conditions ?? []).map((c) => (
                        <Badge key={c} tone="amber">
                          {c}
                        </Badge>
                      ))}
                      {sensitivity && sensitivity !== "public" && <Badge tone={sensitivityTone[sensitivity]}>{sensitivity}</Badge>}
                    </div>
                  </div>
                );
              })}
              {detail.permissions.length === 0 && <Empty text="No permissions" />}
            </div>
          </div>
        )}
      </Modal>
      {creating && (
        <CreateRoleModal
          roles={(data ?? []).filter((r) => r.isSystem)}
          permissions={permissions.data ?? []}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            reload();
          }}
        />
      )}
    </div>
  );
}

function CreateRoleModal({ roles, permissions, onClose, onSaved }: { roles: Role[]; permissions: Permission[]; onClose: () => void; onSaved: () => void }) {
  const [sourceRoleId, setSourceRoleId] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const { busy, error, run } = useAction();
  const source = roles.find((r) => r._id === sourceRoleId);
  const sourceCodes = useMemo(() => new Set(source?.permissions.map((p) => p.code) ?? []), [source]);

  const pickSource = (id: string) => {
    setSourceRoleId(id);
    setSelected(new Set(roles.find((r) => r._id === id)?.permissions.map((p) => p.code) ?? []));
  };

  const toggle = (c: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });

  const added = [...selected].filter((c) => !sourceCodes.has(c));
  const removed = [...sourceCodes].filter((c) => !selected.has(c));
  const visible = permissions.filter((p) => p.code.includes(filter.trim().toLowerCase()));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api("/admin/roles", {
        body: { sourceRoleId, code, name, ...(description ? { description } : {}), addPermissions: added, removePermissions: removed },
      });
      onSaved();
    });
  };

  return (
    <Modal open onClose={onClose} title="New custom role" wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Based on system role">
            <Select value={sourceRoleId} onChange={(e) => pickSource(e.target.value)} placeholder="Select role" required options={roles.map((r) => ({ value: r._id, label: `${r.code} · ${r.name}` }))} />
          </Field>
          <Field label="Code" hint="Uppercase letters, digits and underscores">
            <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} pattern="[A-Z][A-Z0-9_]{1,29}" required placeholder="e.g. QA_LEAD" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={100} required />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Description">
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} rows={2} />
            </Field>
          </div>
        </div>
        {source && (
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted">
                Permissions · <span className="text-success">+{added.length}</span> <span className="text-danger">−{removed.length}</span>
              </span>
              <Input className="w-48" placeholder="Filter…" value={filter} onChange={(e) => setFilter(e.target.value)} />
            </div>
            <div className="max-h-72 divide-y overflow-y-auto rounded-md border">
              {visible.map((p) => {
                const checked = selected.has(p.code);
                const changed = checked !== sourceCodes.has(p.code);
                const blocked = !!source.isExternal && (p.sensitivity === "internal" || p.sensitivity === "restricted") && !sourceCodes.has(p.code);
                return (
                  <label key={p.code} className={cn("flex cursor-pointer items-center gap-2 px-3 py-1.5", changed && (checked ? "bg-success/10" : "bg-danger/10"), blocked && "cursor-not-allowed opacity-50")}>
                    <input type="checkbox" checked={checked} disabled={blocked} onChange={() => toggle(p.code)} />
                    <span className="flex-1 font-mono text-xs">{p.code}</span>
                    <Badge tone={sensitivityTone[p.sensitivity]}>{p.sensitivity}</Badge>
                  </label>
                );
              })}
            </div>
          </div>
        )}
        <p className="text-xs text-muted">New roles need approval from another administrator before they can be granted.</p>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !source}>{busy ? "Creating…" : "Create role"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function ScopeSelect({ scopeType, value, onChange, required }: { scopeType: string; value: string; onChange: (v: string) => void; required?: boolean }) {
  const path = scopeType === "workspace" ? "/workspaces" : scopeType === "client" ? "/clients" : scopeType === "project" ? "/projects" : null;
  const { data, loading } = useApi<Workspace[] | Client[] | Paged<Project>>(path, scopeType === "project" ? { limit: 100 } : undefined);
  if (scopeType === "organization") return null;
  if (scopeType === "work_item")
    return (
      <Field label="Work item ID">
        <Input value={value} onChange={(e) => onChange(e.target.value.trim())} pattern="[a-fA-F0-9]{24}" placeholder="24-character id" required={required} />
      </Field>
    );
  const list = Array.isArray(data) ? data.map((x) => ({ value: x._id, label: x.name })) : (data?.items ?? []).map((p) => ({ value: p._id, label: `${p.code} · ${p.name}` }));
  return (
    <Field label={labelize(scopeType)}>
      <Select value={value} onChange={(e) => onChange(e.target.value)} placeholder={loading ? "Loading…" : `Select ${scopeType}`} options={list} required={required} />
    </Field>
  );
}

function BindingsTab() {
  const [userId, setUserId] = useState("");
  const [scopeType, setScopeType] = useState("");
  const [status, setStatus] = useState("active");
  const { data, error, loading, reload } = useApi<Binding[]>("/admin/role-bindings", { userId, scopeType, status });
  const users = useUsers();
  const [granting, setGranting] = useState(false);
  const [revoking, setRevoking] = useState<Binding | null>(null);
  const action = useAction();

  const approve = (b: Binding) =>
    action.run(async () => {
      await api(`/admin/role-bindings/${b._id}/approve`, { method: "POST" });
      await reload();
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-56">
          <Field label="User">
            <Select value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="All users" options={(users.data?.items ?? []).map((u) => ({ value: u._id, label: u.name }))} />
          </Field>
        </div>
        <div className="w-44">
          <Field label="Scope">
            <Select value={scopeType} onChange={(e) => setScopeType(e.target.value)} placeholder="Any scope" options={SCOPE_TYPES} />
          </Field>
        </div>
        <div className="w-44">
          <Field label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value)} options={["active", "pending_approval", "revoked"]} />
          </Field>
        </div>
        <div className="ml-auto">
          <Button onClick={() => setGranting(true)}>Grant role</Button>
        </div>
      </div>
      <ErrorText error={action.error} />
      <ErrorText error={friendly(error)} />
      {loading && !data ? (
        <Spinner />
      ) : data ? (
        <Table head={["User", "Role", "Scope", "Expires", "Reason", "Status", ""]} empty={data.length === 0}>
          {data.map((b) => (
            <tr key={b._id}>
              <Td>
                <div className="font-medium">{refName(b.userId)}</div>
                <div className="text-xs text-muted">{b.userId?.email}</div>
              </Td>
              <Td>
                <span className="font-mono text-xs font-medium">{b.roleCode}</span>
              </Td>
              <Td>
                <div>{labelize(b.scopeType)}</div>
                {b.scopeType !== "organization" && <div className="font-mono text-xs text-muted">{b.scopeId}</div>}
              </Td>
              <Td className="whitespace-nowrap">{formatDate(b.expiresAt)}</Td>
              <Td className="max-w-xs truncate text-muted">{b.reason ?? "—"}</Td>
              <Td>
                <Badge tone={b.status === "active" ? "green" : b.status === "pending_approval" ? "amber" : "gray"}>{b.status ?? "active"}</Badge>
              </Td>
              <Td className="text-right whitespace-nowrap">
                <div className="flex justify-end gap-2">
                  {b.status === "pending_approval" && (
                    <Button size="sm" disabled={action.busy} onClick={() => approve(b)}>
                      Approve
                    </Button>
                  )}
                  {b.status !== "revoked" && (
                    <Button size="sm" variant="ghost" className="text-danger" onClick={() => setRevoking(b)}>
                      Revoke
                    </Button>
                  )}
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      ) : null}
      {granting && (
        <GrantModal
          users={users.data?.items ?? []}
          onClose={() => setGranting(false)}
          onSaved={() => {
            setGranting(false);
            reload();
          }}
        />
      )}
      {revoking && (
        <RevokeModal
          binding={revoking}
          onClose={() => setRevoking(null)}
          onSaved={() => {
            setRevoking(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function GrantModal({ users, onClose, onSaved }: { users: User[]; onClose: () => void; onSaved: () => void }) {
  const roles = useApi<Role[]>("/admin/roles");
  const [userId, setUserId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [scopeType, setScopeType] = useState("organization");
  const [scopeId, setScopeId] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction();
  const user = users.find((u) => u._id === userId);
  const roleOptions = (roles.data ?? []).filter((r) => r.status === "active" && (!user || !!r.isExternal === !!user.isExternal));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api("/admin/role-bindings", {
        body: {
          userId,
          roleId,
          scopeType,
          ...(scopeType !== "organization" && scopeId ? { scopeId } : {}),
          ...(expiresAt ? { expiresAt } : {}),
          ...(reason ? { reason } : {}),
        },
      });
      onSaved();
    });
  };

  return (
    <Modal open onClose={onClose} title="Grant role">
      <form onSubmit={submit} className="space-y-3">
        <Field label="User">
          <Select value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="Select user" required options={users.map((u) => ({ value: u._id, label: `${u.name}${u.isExternal ? " (external)" : ""}` }))} />
        </Field>
        <Field label="Role">
          <Select value={roleId} onChange={(e) => setRoleId(e.target.value)} placeholder="Select role" required options={roleOptions.map((r) => ({ value: r._id, label: `${r.code} · ${r.name} (${r.tier})` }))} />
        </Field>
        <Field label="Scope type">
          <Select
            value={scopeType}
            onChange={(e) => {
              setScopeType(e.target.value);
              setScopeId("");
            }}
            options={SCOPE_TYPES}
          />
        </Field>
        <ScopeSelect scopeType={scopeType} value={scopeId} onChange={setScopeId} required />
        <Field label="Expires at">
          <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
        </Field>
        <Field label="Reason">
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2} />
        </Field>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? "Granting…" : "Grant"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function RevokeModal({ binding, onClose, onSaved }: { binding: Binding; onClose: () => void; onSaved: () => void }) {
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api(`/admin/role-bindings/${binding._id}/revoke`, { body: reason ? { reason } : {} });
      onSaved();
    });
  };
  return (
    <Modal open onClose={onClose} title="Revoke role">
      <form onSubmit={submit} className="space-y-3">
        <p className="text-muted">
          Revoke <span className="font-mono font-medium text-foreground">{binding.roleCode}</span> from <span className="font-medium text-foreground">{refName(binding.userId)}</span> at {labelize(binding.scopeType)} scope.
        </p>
        <Field label="Reason">
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2} />
        </Field>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" disabled={busy}>
            {busy ? "Revoking…" : "Revoke"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ExplainTab() {
  const users = useUsers();
  const permissions = usePermissions();
  const [userId, setUserId] = useState("");
  const [permission, setPermission] = useState("");
  const [scopeType, setScopeType] = useState("");
  const [scopeId, setScopeId] = useState("");
  const [result, setResult] = useState<Explain | null>(null);
  const { busy, error, run } = useAction();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      setResult(
        await api<Explain>("/admin/explain-access", {
          query: { userId, permission, scopeType, scopeId: scopeType && scopeType !== "organization" ? scopeId : undefined },
        }),
      );
    });
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="User">
            <Select value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="Select user" required options={(users.data?.items ?? []).map((u) => ({ value: u._id, label: u.name }))} />
          </Field>
          <Field label="Permission">
            <Select value={permission} onChange={(e) => setPermission(e.target.value)} placeholder="Select permission" required options={(permissions.data ?? []).map((p) => ({ value: p.code, label: p.code }))} />
          </Field>
          <Field label="Scope type">
            <Select
              value={scopeType}
              onChange={(e) => {
                setScopeType(e.target.value);
                setScopeId("");
              }}
              placeholder="Organization (default)"
              options={SCOPE_TYPES}
            />
          </Field>
          {scopeType && scopeType !== "organization" ? <ScopeSelect scopeType={scopeType} value={scopeId} onChange={setScopeId} required /> : <div />}
          <div className="sm:col-span-2 lg:col-span-4">
            <Button disabled={busy}>{busy ? "Checking…" : "Explain"}</Button>
          </div>
        </form>
      </Card>
      <ErrorText error={friendly(error)} />
      {result && (
        <>
          <Card className={cn("flex flex-wrap items-center gap-3 p-4", result.allowed ? "border-success/40" : "border-danger/40")}>
            <Badge tone={result.allowed ? "green" : "red"}>{result.allowed ? "Allowed" : "Denied"}</Badge>
            <span className="font-mono text-xs">{result.permission}</span>
            <span className="text-xs text-muted">User status: {labelize(result.userStatus)}</span>
          </Card>
          <Table head={["Role", "Scope", "Conditions", "Item conditions"]} empty={result.grants.length === 0}>
            {result.grants.map((g) => (
              <tr key={g.bindingId}>
                <Td className="font-mono text-xs font-medium">{g.role}</Td>
                <Td>
                  <div>{labelize(g.scopeType)}</div>
                  <div className="font-mono text-xs text-muted">{g.scopeId}</div>
                </Td>
                <Td>
                  <div className="flex flex-wrap gap-1">
                    {g.conditions.length ? g.conditions.map((c) => <Badge key={c} tone="amber">{c}</Badge>) : <span className="text-muted">None</span>}
                  </div>
                </Td>
                <Td>
                  <div className="flex flex-wrap gap-1">
                    {g.pendingItemConditions?.length ? g.pendingItemConditions.map((c) => <Badge key={c} tone="blue">{c}</Badge>) : <span className="text-muted">None</span>}
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </div>
  );
}

function PoliciesTab() {
  const policies = useApi<FieldPolicy[]>("/admin/field-policies");
  const rules = useApi<SodRule[]>("/admin/sod-rules");
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="font-semibold">Field policies</h2>
        <p className="text-xs text-muted">Sensitive fields are hidden unless the viewer holds the required permission.</p>
        <ErrorText error={friendly(policies.error)} />
        {policies.loading && !policies.data ? (
          <Spinner />
        ) : policies.data ? (
          <Table head={["Resource", "Field", "Sensitivity", "Required permission", "Source"]} empty={policies.data.length === 0}>
            {policies.data.map((p) => (
              <tr key={p._id}>
                <Td className="font-medium">{p.resource}</Td>
                <Td className="font-mono text-xs">{p.field}</Td>
                <Td>
                  <Badge tone={sensitivityTone[p.sensitivity]}>{p.sensitivity}</Badge>
                </Td>
                <Td className="font-mono text-xs">{p.requiredPermission}</Td>
                <Td className="text-muted">{p.orgId ? "Organization" : "Platform"}</Td>
              </tr>
            ))}
          </Table>
        ) : null}
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Separation of duties</h2>
        <p className="text-xs text-muted">Role combinations that are blocked or flagged when held by the same person.</p>
        <ErrorText error={friendly(rules.error)} />
        {rules.loading && !rules.data ? (
          <Spinner />
        ) : rules.data ? (
          <Table head={["Rule", "Roles", "Scope", "Action", "Status"]} empty={rules.data.length === 0}>
            {rules.data.map((r) => (
              <tr key={r._id}>
                <Td className="font-medium">{r.name}</Td>
                <Td className="font-mono text-xs">
                  {r.roleA} + {r.roleB}
                </Td>
                <Td>{labelize(r.scope)}</Td>
                <Td>
                  <Badge tone={r.action === "block" ? "red" : "amber"}>{r.action}</Badge>
                </Td>
                <Td>
                  <Badge tone={r.isActive ? "green" : "gray"}>{r.isActive ? "Active" : "Inactive"}</Badge>
                </Td>
              </tr>
            ))}
          </Table>
        ) : null}
      </section>
    </div>
  );
}
