"use client";

import { Users } from "lucide-react";
import { useState } from "react";
import { api, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import type { Binding, Project, Role, Team, User } from "@/lib/types";
import { Badge, Button, ErrorText, Field, Modal, Select, Spinner, Table, Td, Textarea, Input, formatDate } from "@/components/ui";

type ExternalMember = { user: { _id: string; name?: string }; roleCode: string };
type Row = { id: string; name: string; email?: string; roleCode: string; scope?: string; expiresAt?: string; external?: boolean; designation?: string; bindingId?: string };

function normalize(list: (Binding | ExternalMember)[]): Row[] {
  return list.map((item, i) => {
    if ("user" in item) return { id: `${item.user?._id ?? i}-${item.roleCode}`, name: item.user?.name ?? "—", roleCode: item.roleCode };
    return {
      id: item._id,
      bindingId: item._id,
      name: item.userId?.name ?? "—",
      email: item.userId?.email,
      roleCode: item.roleCode,
      scope: item.scopeType,
      expiresAt: item.expiresAt,
      external: item.userId?.isExternal,
      designation: item.userId?.designation,
    };
  });
}

export function MembersTab({ project }: { project: Project }) {
  const { me } = useAuth();
  const internal = !me?.user.isExternal;
  const [adding, setAdding] = useState(false);
  const [assigningTeam, setAssigningTeam] = useState(false);
  const { data, error, loading, reload } = useApi<(Binding | ExternalMember)[]>(`/projects/${project._id}/members`);
  const remove = useAction();
  const rows = normalize(data ?? []);

  async function del(row: Row) {
    if (!row.bindingId || !confirm(`Remove ${row.name} (${row.roleCode}) from this project?`)) return;
    await remove.run(() => api(`/projects/${project._id}/members/${row.bindingId}`, { method: "DELETE" }));
    reload();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-muted">{rows.length} member{rows.length === 1 ? "" : "s"}</div>
        {internal && (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setAssigningTeam(true)}>
              <Users className="size-3.5" /> Assign team
            </Button>
            <Button onClick={() => setAdding(true)}>Add member</Button>
          </div>
        )}
      </div>
      <ErrorText error={error ?? remove.error} />
      {loading && !data ? (
        <Spinner />
      ) : internal ? (
        <Table head={["Name", "Email", "Role", "Scope", "Expires", ""]} empty={!rows.length}>
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-surface-2/50">
              <Td>
                <div className="flex items-center gap-2 font-medium">
                  {row.name}
                  {row.external && <Badge tone="amber">External</Badge>}
                </div>
                {row.designation && <div className="text-xs text-muted">{row.designation}</div>}
              </Td>
              <Td className="text-muted">{row.email ?? "—"}</Td>
              <Td>
                <Badge tone="blue">{row.roleCode}</Badge>
              </Td>
              <Td>{row.scope ? <Badge>{row.scope}</Badge> : "—"}</Td>
              <Td className="whitespace-nowrap">{row.expiresAt ? formatDate(row.expiresAt) : "Never"}</Td>
              <Td className="text-right">
                <Button size="sm" variant="ghost" className="text-danger" onClick={() => del(row)} disabled={remove.busy}>
                  Remove
                </Button>
              </Td>
            </tr>
          ))}
        </Table>
      ) : (
        <Table head={["Name", "Role"]} empty={!rows.length}>
          {rows.map((row) => (
            <tr key={row.id}>
              <Td className="font-medium">{row.name}</Td>
              <Td>
                <Badge tone="blue">{row.roleCode}</Badge>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {adding && (
        <AddMemberModal
          project={project}
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            reload();
          }}
        />
      )}
      {assigningTeam && (
        <AssignTeamModal
          project={project}
          onClose={() => setAssigningTeam(false)}
          onDone={() => {
            setAssigningTeam(false);
            reload();
          }}
        />
      )}
    </div>
  );
}

function AddMemberModal({ project, onClose, onDone }: { project: Project; onClose: () => void; onDone: () => void }) {
  const users = useApi<Paged<User>>("/users", { limit: 500, status: "active" });
  const roles = useApi<Role[]>("/admin/roles");
  const [userId, setUserId] = useState("");
  const [roleId, setRoleId] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction();

  const roleOptions = (roles.data ?? [])
    .filter((r) => (r.tier === "T3" || r.tier === "T4") && r.status === "active" && (!r.projectTypes?.length || r.projectTypes.includes(project.type)))
    .map((r) => ({ value: r._id, label: `${r.code} · ${r.name}${r.isExternal ? " (external)" : ""}` }));
  const userOptions = (users.data?.items ?? []).map((u) => ({ value: u._id, label: `${u.name} · ${u.email}${u.isExternal ? " (external)" : ""}` }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = { userId, roleId, expiresAt: expiresAt || undefined, reason: reason || undefined };
    const ok = await run(async () => {
      await api(`/projects/${project._id}/members`, { body });
      return true;
    });
    if (ok) onDone();
  }

  return (
    <Modal open onClose={onClose} title="Add member">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <ErrorText error={users.error ?? roles.error} />
        <Field label="User">
          <Select value={userId} onChange={(e) => setUserId(e.target.value)} options={userOptions} placeholder={users.loading ? "Loading…" : "Select a user"} required />
        </Field>
        <Field label="Role">
          <Select value={roleId} onChange={(e) => setRoleId(e.target.value)} options={roleOptions} placeholder={roles.loading ? "Loading…" : "Select a role"} required />
        </Field>
        <Field label="Expires" hint="Optional. Leave blank for permanent access.">
          <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
        </Field>
        <Field label="Reason">
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} />
        </Field>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !userId || !roleId}>{busy ? "Adding…" : "Add member"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function AssignTeamModal({ project, onClose, onDone }: { project: Project; onClose: () => void; onDone: () => void }) {
  const teams = useApi<Team[]>("/teams");
  const [teamId, setTeamId] = useState("");
  const [result, setResult] = useState<{ added: number; total: number; teamName: string } | null>(null);
  const { busy, error, run } = useAction();

  const teamOptions = (teams.data ?? []).map((t) => ({ value: t._id, label: `${t.name}${t.department ? ` · ${t.department}` : ""} (${(t.memberIds?.length ?? 0) + (t.leadId ? 1 : 0)} members)` }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = await run(async () => api<{ added: number; total: number; teamName: string }>(`/projects/${project._id}/assign-team`, { body: { teamId } }));
    if (res) setResult(res);
  }

  if (result) {
    return (
      <Modal open onClose={onDone} title="Team assigned">
        <p className="text-sm text-muted">
          <strong className="text-foreground">{result.teamName}</strong> — {result.added} new member{result.added === 1 ? "" : "s"} added to the project
          {result.added < result.total ? ` (${result.total - result.added} already had access)` : ""}.
        </p>
        <div className="mt-5 flex justify-end">
          <Button onClick={onDone}>Done</Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title="Assign team to project">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-sm text-muted">All members of the selected team will be given Member access to this project.</p>
        <ErrorText error={teams.error} />
        <Field label="Team">
          <Select value={teamId} onChange={(e) => setTeamId(e.target.value)} options={teamOptions} placeholder={teams.loading ? "Loading…" : "Select a team"} required />
        </Field>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || !teamId}>{busy ? "Assigning…" : "Assign team"}</Button>
        </div>
      </form>
    </Modal>
  );
}
