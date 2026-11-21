"use client";

import { useState } from "react";
import { ImportModal } from "@/components/import-modal";
import { Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import type { Team, User } from "@/lib/types";

function TeamForm({ team, onDone }: { team?: Team; onDone: () => void }) {
  const users = useApi<Paged<User>>("/users", { isExternal: "false", status: "active", limit: 100 });
  const [name, setName] = useState(team?.name ?? "");
  const [department, setDepartment] = useState(team?.department ?? "");
  const [leadId, setLeadId] = useState(team?.leadId?._id ?? "");
  const [memberIds, setMemberIds] = useState<string[]>((team?.memberIds ?? []).map((m) => m._id));
  const [filter, setFilter] = useState("");
  const { busy, error, run } = useAction();

  const people = users.data?.items ?? [];
  const shown = people.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(filter.toLowerCase()));

  const toggle = (id: string) => setMemberIds(memberIds.includes(id) ? memberIds.filter((m) => m !== id) : [...memberIds, id]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const body = { name, department, leadId: leadId || undefined, memberIds };
      if (team) await api(`/teams/${team._id}`, { method: "PATCH", body });
      else await api("/teams", { body });
      onDone();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <Field label="Department">
          <Input value={department} onChange={(e) => setDepartment(e.target.value)} />
        </Field>
      </div>
      <Field label="Team lead">
        <Select value={leadId} onChange={(e) => setLeadId(e.target.value)} placeholder="No lead" options={people.map((u) => ({ value: u._id, label: u.name }))} />
      </Field>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-muted">Members ({memberIds.length})</span>
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter" className="h-7 w-40 text-xs" />
        </div>
        {users.loading ? (
          <Spinner />
        ) : (
          <div className="max-h-64 divide-y overflow-y-auto rounded-md border">
            {shown.length === 0 && <div className="px-3 py-4 text-center text-xs text-muted">No users</div>}
            {shown.map((u) => (
              <label key={u._id} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-surface-2/60">
                <input type="checkbox" checked={memberIds.includes(u._id)} onChange={() => toggle(u._id)} />
                <span className="flex-1">{u.name}</span>
                <span className="text-xs text-muted">{u.designation || u.email}</span>
              </label>
            ))}
          </div>
        )}
      </div>
      <ErrorText error={users.error ?? error} />
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : team ? "Save changes" : "Create team"}
        </Button>
      </div>
    </form>
  );
}

export default function TeamsPage() {
  const { can } = useAuth();
  const { data, error, loading, reload } = useApi<Team[]>("/teams");
  const [editing, setEditing] = useState<Team | "new" | null>(null);
  const action = useAction();
  const manage = can("org.settings.manage");
  const [importing, setImporting] = useState(false);

  const remove = (team: Team) => {
    if (!confirm(`Delete team ${team.name}?`)) return;
    action.run(async () => {
      await api(`/teams/${team._id}`, { method: "DELETE" });
      reload();
    });
  };

  return (
    <div>
      <PageHeader title="Teams" description="Groups of people who work together." actions={
          manage && (
            <>
              {can("user.invite") && (
                <Button variant="secondary" onClick={() => setImporting(true)}>
                  Bulk upload
                </Button>
              )}
              <Button onClick={() => setEditing("new")}>New team</Button>
            </>
          )
        } />
      <div className="mb-3">
        <ErrorText error={error ?? action.error} />
      </div>
      {loading ? (
        <Spinner />
      ) : !data?.length ? (
        <Card>
          <Empty text="No teams yet" />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((t) => (
            <Card key={t._id} className="flex flex-col p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium">{t.name}</div>
                  <div className="text-xs text-muted">{t.department || "No department"}</div>
                </div>
                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">{t.memberIds?.length ?? 0} members</span>
              </div>
              <div className="mt-3 text-xs text-muted">Lead</div>
              <div>{t.leadId?.name ?? "—"}</div>
              <div className="mt-3 flex flex-wrap gap-1">
                {(t.memberIds ?? []).slice(0, 8).map((m) => (
                  <span key={m._id} title={m.email} className="flex h-7 w-7 items-center justify-center rounded-full bg-accent/15 text-xs font-medium text-accent">
                    {(m.name ?? "?").slice(0, 1).toUpperCase()}
                  </span>
                ))}
                {(t.memberIds?.length ?? 0) > 8 && <span className="flex h-7 items-center px-1 text-xs text-muted">+{(t.memberIds?.length ?? 0) - 8}</span>}
              </div>
              {manage && (
                <div className="mt-4 flex justify-end gap-2 border-t pt-3">
                  <Button size="sm" variant="secondary" onClick={() => setEditing(t)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="ghost" className="text-danger" disabled={action.busy} onClick={() => remove(t)}>
                    Delete
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "New team" : "Edit team"} wide>
        {editing && (
          <TeamForm
            team={editing === "new" ? undefined : editing}
            onDone={() => {
              setEditing(null);
              reload();
            }}
          />
        )}
      </Modal>
      <ImportModal kind="users" open={importing} onClose={() => setImporting(false)} onDone={reload} />
    </div>
  );
}
