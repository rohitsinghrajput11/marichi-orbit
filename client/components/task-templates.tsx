"use client";

import { ListChecks, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, Select, Spinner, Textarea, labelize, localToday } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PRIORITIES, type Project } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";

type Item = { title: string; type?: string; description?: string; priority?: string; estimateHours?: number; offsetDays?: number; checklist?: string[]; subtasks?: string[]; visibility?: string };
export type TaskTemplate = { _id: string; name: string; description?: string; projectType: "product" | "service" | "both"; items: Item[]; usageCount?: number; createdBy?: { name: string } };

type Row = { title: string; offsetDays: string; priority: string; estimateHours: string; checklist: string; subtasks: string };

const toRow = (i?: Item): Row => ({ title: i?.title ?? "", offsetDays: String(i?.offsetDays ?? 0), priority: i?.priority ?? "medium", estimateHours: i?.estimateHours ? String(i.estimateHours) : "", checklist: (i?.checklist ?? []).join("\n"), subtasks: (i?.subtasks ?? []).join("\n") });
const lines = (v: string) => v.split("\n").map((l) => l.trim()).filter(Boolean);

export function TaskTemplateEditor({ template, onClose, onSaved }: { template?: TaskTemplate; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(template?.name ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [projectType, setProjectType] = useState<string>(template?.projectType ?? "both");
  const [rows, setRows] = useState<Row[]>(template?.items.length ? template.items.map(toRow) : [toRow()]);
  const [open, setOpen] = useState<number | null>(template ? null : 0);
  const { busy, error, run } = useAction();
  const set = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const body = {
        name,
        description: description || undefined,
        projectType,
        items: rows
          .filter((r) => r.title.trim())
          .map((r) => ({ title: r.title.trim(), offsetDays: Number(r.offsetDays || 0), priority: r.priority, estimateHours: r.estimateHours ? Number(r.estimateHours) : undefined, checklist: lines(r.checklist), subtasks: lines(r.subtasks) })),
      };
      if (template) await api(`/task-templates/${template._id}`, { method: "PATCH", body });
      else await api("/task-templates", { body });
      onSaved();
    });
  };

  return (
    <Modal open onClose={onClose} title={template ? `Edit ${template.name}` : "New task template"} wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <Field label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="e.g. Client onboarding checklist" />
          </Field>
          <Field label="Use on">
            <Select value={projectType} onChange={(e) => setProjectType(e.target.value)} options={[{ value: "both", label: "Any project" }, { value: "service", label: "Service projects" }, { value: "product", label: "Product projects" }]} />
          </Field>
        </div>
        <Field label="Description (optional)">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-muted">Tasks · “Day” is how many days after the start date each task is due</span>
            <Button type="button" size="sm" variant="secondary" onClick={() => { setRows([...rows, toRow()]); setOpen(rows.length); }}>
              <Plus className="size-3.5" /> Add task
            </Button>
          </div>
          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={i} className="rounded-xl border border-border p-2.5">
                <div className="grid grid-cols-[1fr_70px_110px_auto_auto] items-center gap-2">
                  <Input placeholder="Task title" value={r.title} onChange={(e) => set(i, { title: e.target.value })} />
                  <Input type="number" min="0" max="365" title="Due on day" value={r.offsetDays} onChange={(e) => set(i, { offsetDays: e.target.value })} />
                  <Select value={r.priority} onChange={(e) => set(i, { priority: e.target.value })} options={PRIORITIES} />
                  <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(open === i ? null : i)} title="Checklist & subtasks">
                    <ListChecks className="size-3.5" />
                    {(lines(r.checklist).length || lines(r.subtasks).length) ? <span className="text-[10px]">{lines(r.checklist).length + lines(r.subtasks).length}</span> : null}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" className="text-danger" disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
                {open === i && (
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <Field label="Checklist (one per line)">
                      <Textarea rows={3} value={r.checklist} onChange={(e) => set(i, { checklist: e.target.value })} />
                    </Field>
                    <Field label="Subtasks (one per line)">
                      <Textarea rows={3} value={r.subtasks} onChange={(e) => set(i, { subtasks: e.target.value })} />
                    </Field>
                    <Field label="Estimate (hours)">
                      <Input type="number" min="0" step="0.5" value={r.estimateHours} onChange={(e) => set(i, { estimateHours: e.target.value })} />
                    </Field>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" disabled={busy}>
            {busy ? "Saving…" : "Save template"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function TaskTemplateList() {
  const { can } = useAuth();
  const manage = can("template.manage");
  const { data, error, loading, reload } = useApi<TaskTemplate[]>("/task-templates");
  const [editing, setEditing] = useState<TaskTemplate | "new" | null>(null);
  const action = useAction();

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted">Checklists of tasks you repeat often. Add them to any project from the project&apos;s Work items tab → “Use template”.</p>
        {manage && (
          <Button variant="accent" onClick={() => setEditing("new")}>
            <Plus className="size-4" /> New task template
          </Button>
        )}
      </div>
      <ErrorText error={error ?? action.error} />
      {loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <Card>
          <Empty text="No task templates yet." />
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((t) => (
            <Card key={t._id} className="flex flex-col p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="font-semibold">{t.name}</div>
                <Badge>{t.projectType === "both" ? "any project" : t.projectType}</Badge>
              </div>
              {t.description && <p className="mt-1 text-xs text-muted">{t.description}</p>}
              <ul className="mt-3 flex-1 space-y-1 text-xs">
                {t.items.slice(0, 6).map((i, n) => (
                  <li key={n} className="flex gap-2">
                    <span className="w-12 shrink-0 text-muted">day {i.offsetDays ?? 0}</span>
                    <span className="truncate">{i.title}</span>
                    {!!i.subtasks?.length && <span className="text-muted">+{i.subtasks.length}</span>}
                  </li>
                ))}
                {t.items.length > 6 && <li className="text-muted">…and {t.items.length - 6} more</li>}
              </ul>
              <div className="mt-3 flex items-center justify-between border-t border-border pt-2 text-xs text-muted">
                <span>Used {t.usageCount ?? 0}×</span>
                {manage && (
                  <span className="flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(t)}>
                      Edit
                    </Button>
                    <Button size="sm" variant="ghost" className="text-danger" disabled={action.busy} onClick={() => confirm(`Delete ${t.name}?`) && action.run(async () => { await api(`/task-templates/${t._id}`, { method: "DELETE" }); await reload(); })}>
                      Delete
                    </Button>
                  </span>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
      {editing && (
        <TaskTemplateEditor
          template={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

export function ApplyTemplateModal({ project, members, onClose, onDone }: { project: Project; members: { _id: string; name: string }[]; onClose: () => void; onDone: (created: number) => void }) {
  const templates = useApi<TaskTemplate[]>("/task-templates", { projectType: project.type });
  const [templateId, setTemplateId] = useState("");
  const [startDate, setStartDate] = useState(localToday());
  const [assigneeId, setAssigneeId] = useState("");
  const { busy, error, run } = useAction();
  const picked = templates.data?.find((t) => t._id === templateId);

  return (
    <Modal open onClose={onClose} title="Add tasks from a template">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const res = await api<{ created: string[] }>(`/projects/${project._id}/task-templates/${templateId}/apply`, { body: { startDate, assigneeId: assigneeId || undefined } });
            onDone(res.created.length);
          });
        }}
      >
        <Field label="Template">
          <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)} required placeholder={templates.data?.length === 0 ? "No templates yet — create one under Templates" : "Select template"} options={(templates.data ?? []).map((t) => ({ value: t._id, label: `${t.name} (${t.items.length} tasks)` }))} />
        </Field>
        {picked && (
          <ul className="max-h-40 space-y-1 overflow-y-auto rounded-xl bg-surface-2/60 p-3 text-xs">
            {picked.items.map((i, n) => (
              <li key={n} className="flex gap-2">
                <span className="w-12 shrink-0 text-muted">day {i.offsetDays ?? 0}</span>
                <span className="flex-1">{i.title}</span>
                <span className="text-muted">{labelize(i.priority ?? "medium")}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start date (day 0)">
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
          </Field>
          <Field label="Assign all to (optional)">
            <Select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} placeholder="Unassigned" options={members.map((m) => ({ value: m._id, label: m.name }))} />
          </Field>
        </div>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" disabled={busy || !templateId}>
            {busy ? "Adding…" : "Add tasks"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function SaveAsTemplateModal({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const { busy, error, run } = useAction();
  return (
    <Modal open onClose={onClose} title={`Save ${ids.length} task${ids.length === 1 ? "" : "s"} as a template`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api("/task-templates/from-items", { body: { name, ids } });
            onDone();
          });
        }}
      >
        <p className="text-xs text-muted">Titles, descriptions, priorities, estimates, checklists, subtasks and the gaps between due dates are copied.</p>
        <Field label="Template name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" disabled={busy}>
            {busy ? "Saving…" : "Save template"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
