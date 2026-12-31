"use client";

import { Download, X } from "lucide-react";
import { useState } from "react";
import { Badge, Button, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, Textarea, formatDateTime } from "@/components/ui";
import { ImportModal } from "@/components/import-modal";
import { api, download, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import type { Client, Project, Role, User, Workspace } from "@/lib/types";

type RoleRow = Role & { baseRoleCode?: string };
type StatusAction = "suspend" | "activate" | "deactivate";

const LIMIT = 25;

function AssignRoleModal({ user, onClose, onDone }: { user: User; onClose: () => void; onDone: () => void }) {
  const roles = useApi<RoleRow[]>("/admin/roles");
  const workspaces = useApi<Workspace[]>("/workspaces", { status: "active" });
  const clients = useApi<Client[]>("/clients", { status: "active" });
  const projects = useApi<Paged<Project>>("/projects", { limit: 500 });
  const [form, setForm] = useState({ roleId: "", scopeType: "organization", scopeId: "" });
  const { busy, error, run } = useAction();

  const activeRoles = (roles.data ?? []).filter((r) => r.status === "active");
  const role = activeRoles.find((r) => r._id === form.roleId);

  function defaultScope(r?: RoleRow) {
    if (!r) return "organization";
    if (r.tier === "T1") return "organization";
    if (r.tier === "T2") return r.isExternal ? "client" : "workspace";
    return "project";
  }

  const scopeOptions =
    form.scopeType === "workspace"
      ? (workspaces.data ?? []).map((w) => ({ value: w._id, label: w.name }))
      : form.scopeType === "client"
        ? (clients.data ?? []).map((c) => ({ value: c._id, label: c.name }))
        : form.scopeType === "project"
          ? (projects.data?.items ?? []).map((p) => ({ value: p._id, label: `${p.code} · ${p.name}` }))
          : [];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api("/admin/role-bindings", {
        body: {
          userId: user._id,
          roleId: form.roleId,
          scopeType: form.scopeType,
          scopeId: form.scopeType === "organization" ? undefined : form.scopeId || undefined,
        },
      });
      onDone();
    });
  };

  return (
    <Modal open onClose={onClose} title={`Assign role to ${user.name}`}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Role">
          <Select
            value={form.roleId}
            onChange={(e) => {
              const next = activeRoles.find((r) => r._id === e.target.value);
              setForm({ roleId: e.target.value, scopeType: defaultScope(next), scopeId: "" });
            }}
            required
            placeholder={roles.loading ? "Loading…" : "Select a role"}
            options={activeRoles.map((r) => ({ value: r._id, label: `${r.name} (${r.code} · ${r.tier})` }))}
          />
        </Field>
        <Field label="Scope">
          <Select value={form.scopeType} onChange={(e) => setForm({ ...form, scopeType: e.target.value, scopeId: "" })} options={["organization", "workspace", "client", "project"]} />
        </Field>
        {form.scopeType !== "organization" && (
          <Field label={`Select ${form.scopeType}`}>
            <Select value={form.scopeId} onChange={(e) => setForm({ ...form, scopeId: e.target.value })} required placeholder={`Select a ${form.scopeType}`} options={scopeOptions} />
          </Field>
        )}
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Assigning…" : "Assign role"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function defaultScope(role?: RoleRow) {
  if (!role) return "organization";
  if (role.tier === "T1") return "organization";
  if (role.tier === "T2") return role.isExternal ? "client" : "workspace";
  return "project";
}

function InviteForm({ onDone }: { onDone: () => void }) {
  const roles = useApi<RoleRow[]>("/admin/roles");
  const workspaces = useApi<Workspace[]>("/workspaces", { status: "active" });
  const clients = useApi<Client[]>("/clients", { status: "active" });
  const projects = useApi<Paged<Project>>("/projects", { limit: 500 });
  const [form, setForm] = useState({ email: "", name: "", roleId: "", scopeType: "organization", scopeId: "", isExternal: false, clientId: "", designation: "", department: "", expiresAt: "" });
  const { busy, error, run } = useAction();

  const activeRoles = (roles.data ?? []).filter((r) => r.status === "active");
  const role = activeRoles.find((r) => r._id === form.roleId);
  const isClientRole = role?.code === "CL" || role?.baseRoleCode === "CL";

  const scopeOptions =
    form.scopeType === "workspace"
      ? (workspaces.data ?? []).map((w) => ({ value: w._id, label: w.name }))
      : form.scopeType === "client"
        ? (clients.data ?? []).map((c) => ({ value: c._id, label: c.name }))
        : form.scopeType === "project"
          ? (projects.data?.items ?? []).map((p) => ({ value: p._id, label: `${p.code} · ${p.name}` }))
          : [];

  const pickRole = (roleId: string) => {
    const next = activeRoles.find((r) => r._id === roleId);
    setForm({ ...form, roleId, scopeType: defaultScope(next), scopeId: "", isExternal: next?.isExternal ? true : form.isExternal });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api("/users/invite", {
        body: {
          email: form.email,
          name: form.name,
          roleId: form.roleId,
          scopeType: form.scopeType,
          scopeId: form.scopeType === "organization" ? undefined : form.scopeId || undefined,
          isExternal: form.isExternal,
          clientId: form.clientId || undefined,
          designation: form.designation || undefined,
          department: form.department || undefined,
          expiresAt: form.expiresAt || undefined,
        },
      });
      onDone();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus />
        </Field>
        <Field label="Email">
          <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
        </Field>
        <Field label="Role">
          <Select
            value={form.roleId}
            onChange={(e) => pickRole(e.target.value)}
            required
            placeholder={roles.loading ? "Loading…" : "Select a role"}
            options={activeRoles.map((r) => ({ value: r._id, label: `${r.name} (${r.code} · ${r.tier})` }))}
          />
        </Field>
        <Field label="Scope">
          <Select value={form.scopeType} onChange={(e) => setForm({ ...form, scopeType: e.target.value, scopeId: "" })} options={["organization", "workspace", "client", "project"]} />
        </Field>
        {form.scopeType !== "organization" && (
          <div className="sm:col-span-2">
            <Field label={`Scope ${form.scopeType}`}>
              <Select value={form.scopeId} onChange={(e) => setForm({ ...form, scopeId: e.target.value })} required placeholder={`Select a ${form.scopeType}`} options={scopeOptions} />
            </Field>
          </div>
        )}
        <Field label="Designation">
          <Input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
        </Field>
        <Field label="Department">
          <Input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
        </Field>
        <Field label="Access expires" hint="Optional">
          <Input type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
        </Field>
        <Field label={isClientRole ? "Client (required)" : "Client"}>
          <Select
            value={form.clientId}
            onChange={(e) => setForm({ ...form, clientId: e.target.value })}
            required={isClientRole}
            placeholder="None"
            options={(clients.data ?? []).map((c) => ({ value: c._id, label: c.name }))}
          />
        </Field>
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={form.isExternal} disabled={!!role?.isExternal} onChange={(e) => setForm({ ...form, isExternal: e.target.checked })} />
        External user (client or vendor)
      </label>
      <ErrorText error={roles.error ?? error} />
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? "Sending…" : "Send invitation"}
        </Button>
      </div>
    </form>
  );
}

function EditUserForm({ user, onDone }: { user: User; onDone: () => void }) {
  const [form, setForm] = useState({
    designation: user.designation ?? "",
    department: user.department ?? "",
    phone: user.phone ?? "",
    capacityHoursPerWeek: user.capacityHoursPerWeek?.toString() ?? "",
    leaveEntitlementDaysPerYear: (user as any).leaveEntitlementDaysPerYear?.toString() ?? "",
    isClientAdmin: !!user.isClientAdmin,
  });
  const { busy, error, run } = useAction();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api(`/users/${user._id}`, {
        method: "PATCH",
        body: {
          designation: form.designation,
          department: form.department,
          phone: form.phone,
          capacityHoursPerWeek: form.capacityHoursPerWeek === "" ? undefined : Number(form.capacityHoursPerWeek),
          leaveEntitlementDaysPerYear: form.leaveEntitlementDaysPerYear === "" ? undefined : Number(form.leaveEntitlementDaysPerYear),
          ...(user.isExternal ? { isClientAdmin: form.isClientAdmin } : {}),
        },
      });
      onDone();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Designation">
          <Input value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
        </Field>
        <Field label="Department">
          <Input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
        </Field>
        <Field label="Phone">
          <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </Field>
        <Field label="Capacity (hours/week)">
          <Input type="number" min={0} max={80} value={form.capacityHoursPerWeek} onChange={(e) => setForm({ ...form, capacityHoursPerWeek: e.target.value })} />
        </Field>
        {!user.isExternal && (
          <Field label="Leave entitlement (days/year)" hint="e.g. 20 for 20 days annual leave">
            <Input type="number" min={0} max={365} value={form.leaveEntitlementDaysPerYear} onChange={(e) => setForm({ ...form, leaveEntitlementDaysPerYear: e.target.value })} placeholder="Not set" />
          </Field>
        )}
      </div>
      {user.isExternal && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={form.isClientAdmin} onChange={(e) => setForm({ ...form, isClientAdmin: e.target.checked })} />
          Client admin
        </label>
      )}
      <ErrorText error={error} />
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

function StatusForm({ user, action, onDone }: { user: User; action: StatusAction; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [flagged, setFlagged] = useState<number | null>(null);
  const { busy, error, run } = useAction();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const res = await api<{ flaggedTasks: number }>(`/users/${user._id}/${action}`, { body: { reason: reason || undefined } });
      setFlagged(res?.flaggedTasks ?? 0);
      onDone();
    });
  };

  if (flagged !== null) {
    return (
      <div className="space-y-3">
        <p>
          {user.name} is now <span className="font-medium">{action === "activate" ? "active" : action === "suspend" ? "suspended" : "deactivated"}</span>.
        </p>
        {flagged > 0 && <p className="text-warning">{flagged} open task(s) were flagged for reassignment.</p>}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-muted">
        {action === "activate" ? "Restore access for" : action === "suspend" ? "Temporarily block access for" : "Permanently remove access for"} {user.name}.
      </p>
      <Field label="Reason (optional)">
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
      </Field>
      <ErrorText error={error} />
      <div className="flex justify-end">
        <Button type="submit" variant={action === "activate" ? "primary" : "danger"} disabled={busy}>
          {busy ? "Working…" : action === "activate" ? "Activate" : action === "suspend" ? "Suspend" : "Deactivate"}
        </Button>
      </div>
    </form>
  );
}

export default function PeoplePage() {
  const { can, me } = useAuth();
  const [status, setStatus] = useState("");
  const [external, setExternal] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<Paged<User>>("/users", { status, isExternal: external, search, page, limit: LIMIT });
  const clientsData = useApi<Client[]>("/clients", { status: "active" });
  const clientMap = Object.fromEntries((clientsData.data ?? []).map((c) => [c._id, c.name]));
  const [modal, setModal] = useState<"invite" | "bulk" | null>(null);
  const [editing, setEditing] = useState<User | null>(null);
  const [assigningRole, setAssigningRole] = useState<User | null>(null);
  const [statusAction, setStatusAction] = useState<{ user: User; action: StatusAction } | null>(null);
  const rowAction = useAction();
  const [notice, setNotice] = useState<string | null>(null);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  const quick = (path: string, message: string) =>
    rowAction.run(async () => {
      await api(path, { method: "POST" });
      setNotice(message);
      reload();
    });

  const exportCsv = () =>
    rowAction.run(() => download("/users/export", `people-${new Date().toISOString().slice(0, 10)}.csv`, { status, isExternal: external }));

  return (
    <div>
      <PageHeader
        title="People"
        description="Everyone in your organization, including client and vendor users."
        actions={
          <>
            {can("user.view") && (
              <Button variant="secondary" disabled={rowAction.busy} onClick={exportCsv}>
                <Download className="size-4" /> Export CSV
              </Button>
            )}
            {can("user.invite") && (
              <>
                <Button variant="secondary" onClick={() => setModal("bulk")}>
                  Bulk upload
                </Button>
                <Button onClick={() => setModal("invite")}>Invite user</Button>
              </>
            )}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearch(searchInput.trim());
          }}
        >
          <Input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search name or email" className="w-60" />
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </form>
        <Select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          placeholder="All statuses"
          options={["invited", "active", "suspended", "deactivated"]}
          className="w-40"
        />
        <Select
          value={external}
          onChange={(e) => {
            setExternal(e.target.value);
            setPage(1);
          }}
          placeholder="Internal and external"
          options={[
            { value: "false", label: "Internal only" },
            { value: "true", label: "External only" },
          ]}
          className="w-48"
        />
      </div>
      <div className="mb-3 space-y-2">
        <ErrorText error={error ?? rowAction.error} />
        {notice && (
          <div className="flex items-center justify-between rounded-md border border-success/30 bg-success/10 px-3 py-2 text-success">
            {notice}
            <button className="cursor-pointer" onClick={() => setNotice(null)}>
              <X className="size-4" />
            </button>
          </div>
        )}
      </div>
      {loading ? (
        <Spinner />
      ) : (
        <Table head={["Name", "Email", "Designation", "Department", "Client", "Status", "Last login", ""]} empty={!data?.items.length}>
          {data?.items.map((u) => (
            <tr key={u._id}>
              <Td>
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-medium text-accent">{u.name.slice(0, 1).toUpperCase()}</span>
                  <span className="font-medium">{u.name}</span>
                </div>
              </Td>
              <Td className="text-muted">{u.email}</Td>
              <Td>{u.designation || "—"}</Td>
              <Td>{u.department || "—"}</Td>
              <Td>
                {u.isExternal ? (
                  <div className="flex flex-col gap-0.5">
                    <Badge tone="blue">{u.isClientAdmin ? "Client admin" : "External"}</Badge>
                    {u.clientId && clientMap[u.clientId] && <span className="text-xs text-muted">{clientMap[u.clientId]}</span>}
                  </div>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </Td>
              <Td>
                <Badge>{u.status}</Badge>
              </Td>
              <Td className="whitespace-nowrap text-xs text-muted">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}</Td>
              <Td>
                <div className="flex justify-end gap-1">
                  {can("user.update") && (
                    <Button size="sm" variant="ghost" onClick={() => setEditing(u)}>
                      Edit
                    </Button>
                  )}
                  {can("user.update") && (
                    <Button size="sm" variant="ghost" onClick={() => setAssigningRole(u)}>
                      Assign role
                    </Button>
                  )}
                  {u.status === "invited" && can("user.invite") && (
                    <Button size="sm" variant="ghost" disabled={rowAction.busy} onClick={() => quick(`/users/${u._id}/resend-invitation`, `Invitation re-sent to ${u.email}`)}>
                      Resend
                    </Button>
                  )}
                  {u.status === "active" && !u.isExternal && can("user.update") && u._id !== me?.user._id && (
                    <Button size="sm" variant="ghost" disabled={rowAction.busy} onClick={() => confirm(`Send a password reset email to ${u.name}?`) && quick(`/users/${u._id}/force-password-reset`, `Password reset email sent to ${u.email}`)}>
                      Force reset
                    </Button>
                  )}
                  {can("user.deactivate") && u._id !== me?.user._id && (
                    <>
                      {u.status === "active" && (
                        <Button size="sm" variant="ghost" onClick={() => setStatusAction({ user: u, action: "suspend" })}>
                          Suspend
                        </Button>
                      )}
                      {(u.status === "suspended" || u.status === "deactivated") && (
                        <Button size="sm" variant="ghost" onClick={() => setStatusAction({ user: u, action: "activate" })}>
                          Activate
                        </Button>
                      )}
                      {u.status !== "deactivated" && (
                        <Button size="sm" variant="ghost" className="text-danger" onClick={() => setStatusAction({ user: u, action: "deactivate" })}>
                          Deactivate
                        </Button>
                      )}
                      {u.status === "active" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={rowAction.busy}
                          onClick={() => confirm(`Sign ${u.name} out of all sessions?`) && quick(`/users/${u._id}/revoke-sessions`, `Sessions revoked for ${u.name}`)}
                        >
                          Revoke sessions
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {data && (
        <div className="mt-3 flex items-center justify-between text-xs text-muted">
          <span>
            {data.total} {data.total === 1 ? "person" : "people"}{data.total > LIMIT ? ` · page ${page} of ${pages}` : ""}
          </span>
          {data.total > LIMIT && (
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </div>
          )}
        </div>
      )}

      <Modal open={modal === "invite"} onClose={() => setModal(null)} title="Invite user" wide>
        {modal === "invite" && (
          <InviteForm
            onDone={() => {
              setModal(null);
              setNotice("Invitation sent");
              reload();
            }}
          />
        )}
      </Modal>
      <ImportModal kind="users" open={modal === "bulk"} onClose={() => setModal(null)} onDone={reload} />
      <Modal open={!!editing} onClose={() => setEditing(null)} title={`Edit ${editing?.name ?? "user"}`}>
        {editing && (
          <EditUserForm
            user={editing}
            onDone={() => {
              setEditing(null);
              reload();
            }}
          />
        )}
      </Modal>
      {assigningRole && (
        <AssignRoleModal
          user={assigningRole}
          onClose={() => setAssigningRole(null)}
          onDone={() => {
            setAssigningRole(null);
            setNotice(`Role assigned to ${assigningRole.name}`);
          }}
        />
      )}
      <Modal open={!!statusAction} onClose={() => setStatusAction(null)} title={statusAction ? `${statusAction.action === "activate" ? "Activate" : statusAction.action === "suspend" ? "Suspend" : "Deactivate"} user` : ""}>
        {statusAction && <StatusForm user={statusAction.user} action={statusAction.action} onDone={reload} />}
      </Modal>
    </div>
  );
}
