"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";
import type { Binding, Project, Risk } from "@/lib/types";
import { refName } from "@/lib/types";
import { Badge, Button, ErrorText, Field, Input, Modal, Select, Spinner, Table, Td, Textarea, cn, formatDate, toDateInput } from "@/components/ui";

const STATUSES = ["open", "mitigated", "closed"];
const SEVERITIES = ["low", "medium", "high", "critical"];
const PROBABILITIES = ["low", "medium", "high"];

function memberOptions(bindings: Binding[] | null) {
  const seen = new Map<string, string>();
  for (const b of bindings ?? []) {
    if (b.userId?._id && !seen.has(b.userId._id)) seen.set(b.userId._id, b.userId.name ?? b.userId.email ?? "Unknown");
  }
  return [...seen].map(([value, label]) => ({ value, label }));
}

function scoreClass(score: number) {
  if (score >= 9) return "bg-danger text-white";
  if (score >= 6) return "bg-danger/15 text-danger";
  if (score >= 3) return "bg-warning/15 text-warning";
  return "bg-success/15 text-success";
}

export function RisksTab({ project }: { project: Project }) {
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<Risk | "new" | null>(null);
  const { data, error, loading, reload } = useApi<Risk[]>(`/projects/${project._id}/risks`, { status });
  const members = useApi<Binding[]>(`/projects/${project._id}/members`);
  const remove = useAction();

  async function del(risk: Risk) {
    if (!confirm(`Delete risk "${risk.title}"?`)) return;
    await remove.run(() => api(`/risks/${risk._id}`, { method: "DELETE" }));
    reload();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-48">
          <Select value={status} onChange={(e) => setStatus(e.target.value)} options={STATUSES} placeholder="All statuses" />
        </div>
        <Button onClick={() => setEditing("new")}>New risk</Button>
      </div>
      <ErrorText error={error ?? remove.error} />
      {loading && !data ? (
        <Spinner />
      ) : (
        <Table head={["Score", "Title", "Severity", "Probability", "Status", "Owner", "Due", ""]} empty={!data?.length}>
          {data?.map((risk) => (
            <tr key={risk._id} className="hover:bg-surface-2/50">
              <Td>
                <span className={cn("inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold tabular-nums", scoreClass(risk.score ?? 0))}>
                  {risk.score ?? 0}
                </span>
              </Td>
              <Td>
                <button className="cursor-pointer text-left font-medium hover:underline" onClick={() => setEditing(risk)}>
                  {risk.title}
                </button>
                {risk.mitigation && <div className="mt-0.5 line-clamp-1 text-xs text-muted">{risk.mitigation}</div>}
              </Td>
              <Td>
                <Badge>{risk.severity}</Badge>
              </Td>
              <Td>
                <Badge>{risk.probability}</Badge>
              </Td>
              <Td>
                <Badge tone={risk.status === "mitigated" ? "blue" : undefined}>{risk.status}</Badge>
              </Td>
              <Td>{refName(risk.ownerId)}</Td>
              <Td className="whitespace-nowrap">{formatDate(risk.dueDate)}</Td>
              <Td className="text-right whitespace-nowrap">
                <Button size="sm" variant="ghost" onClick={() => setEditing(risk)}>
                  Edit
                </Button>
                <Button size="sm" variant="ghost" className="text-danger" onClick={() => del(risk)} disabled={remove.busy}>
                  Delete
                </Button>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {editing && (
        <RiskModal
          projectId={project._id}
          risk={editing === "new" ? null : editing}
          members={memberOptions(members.data)}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function RiskModal({
  projectId,
  risk,
  members,
  onClose,
  onDone,
}: {
  projectId: string;
  risk: Risk | null;
  members: { value: string; label: string }[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [form, setForm] = useState({
    title: risk?.title ?? "",
    description: risk?.description ?? "",
    severity: risk?.severity ?? "medium",
    probability: risk?.probability ?? "medium",
    mitigation: risk?.mitigation ?? "",
    ownerId: risk?.ownerId?._id ?? "",
    dueDate: toDateInput(risk?.dueDate),
    status: risk?.status ?? "open",
  });
  const { busy, error, run } = useAction();
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = {
      title: form.title,
      description: form.description,
      severity: form.severity,
      probability: form.probability,
      mitigation: form.mitigation,
      ownerId: form.ownerId || undefined,
      dueDate: form.dueDate || undefined,
      ...(risk ? { status: form.status } : {}),
    };
    const ok = await run(() => (risk ? api(`/risks/${risk._id}`, { method: "PATCH", body }) : api(`/projects/${projectId}/risks`, { body })));
    if (ok) onDone();
  }

  return (
    <Modal open onClose={onClose} title={risk ? "Edit risk" : "New risk"} wide>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Title">
          <Input value={form.title} onChange={set("title")} required maxLength={200} autoFocus />
        </Field>
        <Field label="Description">
          <Textarea value={form.description} onChange={set("description")} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Severity">
            <Select value={form.severity} onChange={set("severity")} options={SEVERITIES} />
          </Field>
          <Field label="Probability">
            <Select value={form.probability} onChange={set("probability")} options={PROBABILITIES} />
          </Field>
          {risk && (
            <Field label="Status">
              <Select value={form.status} onChange={set("status")} options={STATUSES} />
            </Field>
          )}
        </div>
        <Field label="Mitigation">
          <Textarea value={form.mitigation} onChange={set("mitigation")} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Owner">
            <Select value={form.ownerId} onChange={set("ownerId")} options={members} placeholder="Unassigned" />
          </Field>
          <Field label="Due date">
            <Input type="date" value={form.dueDate} onChange={set("dueDate")} />
          </Field>
        </div>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !form.title.trim()}>{busy ? "Saving…" : risk ? "Save changes" : "Create risk"}</Button>
        </div>
      </form>
    </Modal>
  );
}
