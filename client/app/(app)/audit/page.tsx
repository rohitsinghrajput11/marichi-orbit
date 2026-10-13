"use client";

import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, formatDateTime } from "@/components/ui";
import { download, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import type { AuditEvent, Project, User } from "@/lib/types";

type Event = AuditEvent & { before?: unknown; after?: unknown };

const LIMIT = 25;

export default function AuditPage() {
  const { can } = useAuth();
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [actorId, setActorId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Event | null>(null);
  const filters = { action: action.trim(), entityType: entityType.trim(), actorId, projectId, from, to };
  const { data, error, loading } = useApi<Paged<Event>>("/audit-events", { ...filters, page, limit: LIMIT });
  const users = useApi<Paged<User>>("/users", { limit: 100 });
  const projects = useApi<Paged<Project>>("/projects", { limit: 100 });
  const exporter = useAction();

  const actorName = (actor: Event["actorId"]) => {
    if (!actor) return "System";
    if (typeof actor === "object") return actor.name ?? actor._id;
    return users.data?.items.find((u) => u._id === actor)?.name ?? actor;
  };
  const projectName = (id?: string) => {
    const p = projects.data?.items.find((x) => x._id === id);
    return p ? p.code : id;
  };

  const set = (fn: (v: string) => void) => (e: { target: { value: string } }) => {
    fn(e.target.value);
    setPage(1);
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const denied = error && /permission|forbidden/i.test(error);

  return (
    <div>
      <PageHeader
        title="Audit log"
        description="Append-only record of security and data changes across the organization."
        actions={
          can("org.audit.export") && (
            <Button variant="secondary" disabled={exporter.busy} onClick={() => exporter.run(() => download("/audit-events/export", "audit.csv", filters))}>
              {exporter.busy ? "Exporting…" : "Export CSV"}
            </Button>
          )
        }
      />
      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="Action">
            <Input value={action} onChange={set(setAction)} placeholder="e.g. role.approved" />
          </Field>
          <Field label="Entity type">
            <Input value={entityType} onChange={set(setEntityType)} placeholder="e.g. Project" />
          </Field>
          <Field label="Actor">
            <Select value={actorId} onChange={set(setActorId)} placeholder="Anyone" options={(users.data?.items ?? []).map((u) => ({ value: u._id, label: u.name }))} />
          </Field>
          <Field label="Project">
            <Select value={projectId} onChange={set(setProjectId)} placeholder="Any project" options={(projects.data?.items ?? []).map((p) => ({ value: p._id, label: `${p.code} · ${p.name}` }))} />
          </Field>
          <Field label="From">
            <Input type="date" value={from} onChange={set(setFrom)} />
          </Field>
          <Field label="To">
            <Input type="date" value={to} onChange={set(setTo)} />
          </Field>
        </div>
      </Card>
      <div className="space-y-3">
        <ErrorText error={exporter.error} />
        {denied ? (
          <Card>
            <Empty text="You don't have access to the audit log." />
          </Card>
        ) : (
          <ErrorText error={error} />
        )}
        {loading && !data ? (
          <Spinner />
        ) : data && !denied ? (
          <>
            <Table head={["Timestamp", "Actor", "Action", "Entity", "Project", "IP"]} empty={data.items.length === 0}>
              {data.items.map((e) => (
                <tr key={e._id} className="cursor-pointer hover:bg-surface-2/50" onClick={() => setSelected(e)}>
                  <Td className="whitespace-nowrap tabular-nums text-muted">{formatDateTime(e.timestamp)}</Td>
                  <Td className="font-medium">{actorName(e.actorId)}</Td>
                  <Td>
                    <Badge tone="blue">{e.action}</Badge>
                  </Td>
                  <Td>
                    <div>{e.entityType ?? "—"}</div>
                    {e.entityId && <div className="font-mono text-xs text-muted">{e.entityId}</div>}
                  </Td>
                  <Td className="font-mono text-xs">{e.projectId ? projectName(e.projectId) : "—"}</Td>
                  <Td className="font-mono text-xs text-muted">{e.ip ?? "—"}</Td>
                </tr>
              ))}
            </Table>
            <div className="flex items-center justify-between text-xs text-muted">
              <span>
                {data.total} event{data.total === 1 ? "" : "s"} · page {data.page} of {pages}
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                <Button size="sm" variant="secondary" disabled={page >= pages || loading} onClick={() => setPage(page + 1)}>
                  Next
                </Button>
              </div>
            </div>
          </>
        ) : null}
      </div>
      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.action ?? "Event"} wide>
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Info label="When" value={formatDateTime(selected.timestamp)} />
              <Info label="Actor" value={actorName(selected.actorId)} />
              <Info label="Entity" value={`${selected.entityType ?? "—"}${selected.entityId ? ` · ${selected.entityId}` : ""}`} />
              <Info label="IP" value={selected.ip ?? "—"} />
            </div>
            <JsonBlock label="Before" value={selected.before} />
            <JsonBlock label="After" value={selected.after} />
            <JsonBlock label="Metadata" value={selected.metadata} />
          </div>
        )}
      </Modal>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className="break-all">{value}</div>
    </div>
  );
}

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  if (value === undefined || value === null) return null;
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-muted">{label}</div>
      <pre className="max-h-72 overflow-auto rounded-md bg-surface-2 p-3 font-mono text-xs">{JSON.stringify(value, null, 2)}</pre>
    </div>
  );
}
