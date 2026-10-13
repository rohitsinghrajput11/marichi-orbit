"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";
import type { Binding, Issue, Project } from "@/lib/types";
import { refName } from "@/lib/types";
import { Badge, Button, ErrorText, Field, Input, Modal, Select, Spinner, Table, Td, Textarea, formatDate, toDateInput } from "@/components/ui";

const STATUSES = ["open", "in_progress", "resolved", "closed"];
const SEVERITIES = ["low", "medium", "high", "critical"];

function memberOptions(bindings: Binding[] | null) {
  const seen = new Map<string, string>();
  for (const b of bindings ?? []) {
    if (b.userId?._id && !seen.has(b.userId._id)) seen.set(b.userId._id, b.userId.name ?? b.userId.email ?? "Unknown");
  }
  return [...seen].map(([value, label]) => ({ value, label }));
}

export function IssuesTab({ project }: { project: Project }) {
  const [status, setStatus] = useState("");
  const [severity, setSeverity] = useState("");
  const [editing, setEditing] = useState<Issue | "new" | null>(null);
  const { data, error, loading, reload } = useApi<Issue[]>(`/projects/${project._id}/issues`, { status, severity });
  const members = useApi<Binding[]>(`/projects/${project._id}/members`);
  const remove = useAction();

  async function del(issue: Issue) {
    if (!confirm(`Delete issue "${issue.title}"?`)) return;
    await remove.run(() => api(`/issues/${issue._id}`, { method: "DELETE" }));
    reload();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <div className="w-44">
            <Select value={status} onChange={(e) => setStatus(e.target.value)} options={STATUSES} placeholder="All statuses" />
          </div>
          <div className="w-44">
            <Select value={severity} onChange={(e) => setSeverity(e.target.value)} options={SEVERITIES} placeholder="All severities" />
          </div>
        </div>
        <Button onClick={() => setEditing("new")}>New issue</Button>
      </div>
      <ErrorText error={error ?? remove.error} />
      {loading && !data ? (
        <Spinner />
      ) : (
        <Table head={["Title", "Severity", "Status", "Owner", "Assignee", "Due", ""]} empty={!data?.length}>
          {data?.map((issue) => (
            <tr key={issue._id} className="hover:bg-surface-2/50">
              <Td>
                <button className="cursor-pointer text-left font-medium hover:underline" onClick={() => setEditing(issue)}>
                  {issue.title}
                </button>
                {issue.resolution && <div className="mt-0.5 line-clamp-1 text-xs text-muted">{issue.resolution}</div>}
              </Td>
              <Td>
                <Badge>{issue.severity}</Badge>
              </Td>
              <Td>
                <Badge>{issue.status}</Badge>
              </Td>
              <Td>{refName(issue.ownerId)}</Td>
              <Td>{refName(issue.assigneeId)}</Td>
              <Td className="whitespace-nowrap">{formatDate(issue.dueDate)}</Td>
              <Td className="text-right whitespace-nowrap">
                <Button size="sm" variant="ghost" onClick={() => setEditing(issue)}>
                  Edit
                </Button>
                <Button size="sm" variant="ghost" className="text-danger" onClick={() => del(issue)} disabled={remove.busy}>
                  Delete
                </Button>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {editing && (
        <IssueModal
          projectId={project._id}
          issue={editing === "new" ? null : editing}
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

function IssueModal({
  projectId,
  issue,
  members,
  onClose,
  onDone,
}: {
  projectId: string;
  issue: Issue | null;
  members: { value: string; label: string }[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [form, setForm] = useState({
    title: issue?.title ?? "",
    description: issue?.description ?? "",
    severity: issue?.severity ?? "medium",
    ownerId: issue?.ownerId?._id ?? "",
    assigneeId: issue?.assigneeId?._id ?? "",
    dueDate: toDateInput(issue?.dueDate),
    status: issue?.status ?? "open",
    resolution: issue?.resolution ?? "",
  });
  const { busy, error, setError, run } = useAction();
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const needsResolution = form.status === "resolved";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (needsResolution && !form.resolution.trim()) {
      setError("A resolution is required to resolve an issue");
      return;
    }
    const base = {
      title: form.title,
      description: form.description,
      severity: form.severity,
      ownerId: form.ownerId || undefined,
      assigneeId: form.assigneeId || undefined,
      dueDate: form.dueDate || undefined,
    };
    const ok = await run(() =>
      issue
        ? api(`/issues/${issue._id}`, { method: "PATCH", body: { ...base, status: form.status, resolution: form.resolution || undefined } })
        : api(`/projects/${projectId}/issues`, { body: base }),
    );
    if (ok) onDone();
  }

  return (
    <Modal open onClose={onClose} title={issue ? "Edit issue" : "New issue"} wide>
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
          {issue && (
            <Field label="Status">
              <Select value={form.status} onChange={set("status")} options={STATUSES} />
            </Field>
          )}
          <Field label="Due date">
            <Input type="date" value={form.dueDate} onChange={set("dueDate")} />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Owner">
            <Select value={form.ownerId} onChange={set("ownerId")} options={members} placeholder="Unassigned" />
          </Field>
          <Field label="Assignee">
            <Select value={form.assigneeId} onChange={set("assigneeId")} options={members} placeholder="Unassigned" />
          </Field>
        </div>
        {issue && (
          <Field label={needsResolution ? "Resolution (required)" : "Resolution"}>
            <Textarea value={form.resolution} onChange={set("resolution")} required={needsResolution} />
          </Field>
        )}
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !form.title.trim()}>{busy ? "Saving…" : issue ? "Save changes" : "Create issue"}</Button>
        </div>
      </form>
    </Modal>
  );
}
