"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { TaskTemplateList } from "@/components/task-templates";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, Table, Tabs, Td, Textarea, labelize } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import { PRIORITIES, type Project, type Template } from "@/lib/types";

const ITEM_TYPES = ["epic", "user_story", "feature", "task", "subtask", "bug", "deliverable"];

function split(value: string, separator: string) {
  const parts = value.split(separator).map((v) => v.trim()).filter(Boolean);
  return parts.length ? parts : undefined;
}

type MilestoneRow = { key: string; name: string; kind: string; offsetDays: string };
type ItemRow = { key: string; type: string; title: string; parentKey: string; milestoneKey: string; estimateHours: string; priority: string; visibility: string; labels: string; checklist: string };
type TemplateDetail = Omit<Template, "milestones" | "workItems"> & {
  milestones?: { key: string; name: string; kind?: string; offsetDays?: number }[];
  workItems?: { key: string; type: string; title: string; parentKey?: string; milestoneKey?: string; estimateHours?: number; priority?: string; labels?: string[]; checklist?: string[] }[];
};

function TemplateView({ id, onChanged }: { id: string; onChanged: () => void }) {
  const { can } = useAuth();
  const { data, error, loading, reload } = useApi<TemplateDetail>(`/templates/${id}`);
  const action = useAction();

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorText error={error} />;

  const setStatus = (status: string) =>
    action.run(async () => {
      await api(`/templates/${id}`, { method: "PATCH", body: { status } });
      await reload();
      onChanged();
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="blue">{data.projectType}</Badge>
        <Badge>{data.status}</Badge>
      </div>
      {data.description && <p className="whitespace-pre-wrap text-muted">{data.description}</p>}
      <div>
        <div className="mb-2 text-xs font-medium text-muted">Milestones ({data.milestones?.length ?? 0})</div>
        {!data.milestones?.length ? (
          <div className="text-muted">No milestones</div>
        ) : (
          <div className="divide-y rounded-md border">
            {data.milestones.map((m) => (
              <div key={m.key} className="flex items-center gap-3 px-3 py-2">
                <span className="w-20 shrink-0 font-mono text-xs text-muted">{m.key}</span>
                <span className="flex-1">{m.name}</span>
                {m.kind && <Badge>{m.kind}</Badge>}
                <span className="w-16 text-right text-xs text-muted">+{m.offsetDays ?? 0}d</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div>
        <div className="mb-2 text-xs font-medium text-muted">Work items ({data.workItems?.length ?? 0})</div>
        {!data.workItems?.length ? (
          <div className="text-muted">No work items</div>
        ) : (
          <div className="max-h-80 divide-y overflow-y-auto rounded-md border">
            {data.workItems.map((w) => (
              <div key={w.key} className="flex items-center gap-3 px-3 py-2">
                <span className="w-20 shrink-0 font-mono text-xs text-muted">{w.key}</span>
                <span className="min-w-0 flex-1 truncate">
                  {w.parentKey && <span className="text-muted">↳ </span>}
                  {w.title}
                </span>
                <Badge tone="gray">{w.type}</Badge>
                {w.milestoneKey && <span className="text-xs text-muted">{w.milestoneKey}</span>}
                {w.priority && <Badge>{w.priority}</Badge>}
                {!!w.labels?.length && <span className="text-xs text-muted">{w.labels.join(", ")}</span>}
                {!!w.checklist?.length && <span className="text-xs text-muted">{w.checklist.length} checks</span>}
                {w.estimateHours !== undefined && <span className="w-12 text-right text-xs text-muted">{w.estimateHours}h</span>}
              </div>
            ))}
          </div>
        )}
      </div>
      <ErrorText error={action.error} />
      {can("template.manage") && (
        <div className="flex justify-end">
          {data.status === "active" ? (
            <Button variant="danger" disabled={action.busy} onClick={() => setStatus("archived")}>
              Archive
            </Button>
          ) : (
            <Button variant="secondary" disabled={action.busy} onClick={() => setStatus("active")}>
              Restore
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function TemplateForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [projectType, setProjectType] = useState("product");
  const [milestones, setMilestones] = useState<MilestoneRow[]>([]);
  const [items, setItems] = useState<ItemRow[]>([]);
  const { busy, error, run } = useAction();

  const setMilestone = (i: number, patch: Partial<MilestoneRow>) => setMilestones(milestones.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  const setItem = (i: number, patch: Partial<ItemRow>) => setItems(items.map((w, j) => (j === i ? { ...w, ...patch } : w)));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api("/templates", {
        body: {
          name,
          description: description || undefined,
          projectType,
          milestones: milestones.map((m) => ({ key: m.key, name: m.name, kind: m.kind, offsetDays: m.offsetDays === "" ? undefined : Number(m.offsetDays) })),
          workItems: items.map((w) => ({
            key: w.key,
            type: w.type,
            title: w.title,
            parentKey: w.parentKey || undefined,
            milestoneKey: w.milestoneKey || undefined,
            estimateHours: w.estimateHours === "" ? undefined : Number(w.estimateHours),
            priority: w.priority || undefined,
            visibility: w.visibility || undefined,
            labels: split(w.labels, ","),
            checklist: split(w.checklist, ";"),
          })),
        },
      });
      onDone();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <Field label="Project type">
          <Select value={projectType} onChange={(e) => setProjectType(e.target.value)} options={["product", "service"]} />
        </Field>
      </div>
      <Field label="Description">
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
      </Field>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-muted">Milestones</span>
          <Button type="button" size="sm" variant="secondary" onClick={() => setMilestones([...milestones, { key: `M${milestones.length + 1}`, name: "", kind: "milestone", offsetDays: "" }])}>
            Add milestone
          </Button>
        </div>
        <div className="space-y-2">
          {milestones.map((m, i) => (
            <div key={i} className="grid grid-cols-[5rem_1fr_7rem_5rem_auto] gap-2">
              <Input placeholder="Key" value={m.key} onChange={(e) => setMilestone(i, { key: e.target.value })} required />
              <Input placeholder="Name" value={m.name} onChange={(e) => setMilestone(i, { name: e.target.value })} required />
              <Select value={m.kind} onChange={(e) => setMilestone(i, { kind: e.target.value })} options={["phase", "milestone"]} />
              <Input placeholder="Days" type="number" min={0} value={m.offsetDays} onChange={(e) => setMilestone(i, { offsetDays: e.target.value })} />
              <Button type="button" variant="ghost" onClick={() => setMilestones(milestones.filter((_, j) => j !== i))}>
                <X className="size-4" />
              </Button>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-muted">Work items</span>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setItems([...items, { key: `W${items.length + 1}`, type: projectType === "service" ? "deliverable" : "task", title: "", parentKey: "", milestoneKey: "", estimateHours: "", priority: "", visibility: "", labels: "", checklist: "" }])}
          >
            Add work item
          </Button>
        </div>
        <div className="space-y-2">
          {items.map((w, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 rounded-md border p-2 sm:grid-cols-6">
              <Input placeholder="Key" value={w.key} onChange={(e) => setItem(i, { key: e.target.value })} required />
              <Select value={w.type} onChange={(e) => setItem(i, { type: e.target.value })} options={ITEM_TYPES} />
              <Input className="col-span-2 sm:col-span-4" placeholder="Title" value={w.title} onChange={(e) => setItem(i, { title: e.target.value })} required />
              <Select
                className="sm:col-span-2"
                value={w.parentKey}
                onChange={(e) => setItem(i, { parentKey: e.target.value })}
                placeholder="No parent"
                options={items.filter((_, j) => j !== i && items[j].key).map((p) => ({ value: p.key, label: `Parent: ${p.key}` }))}
              />
              <Select
                className="sm:col-span-2"
                value={w.milestoneKey}
                onChange={(e) => setItem(i, { milestoneKey: e.target.value })}
                placeholder="No milestone"
                options={milestones.filter((m) => m.key).map((m) => ({ value: m.key, label: `${m.key} ${m.name}` }))}
              />
              <Input placeholder="Est. hours" type="number" min={0} step="0.5" value={w.estimateHours} onChange={(e) => setItem(i, { estimateHours: e.target.value })} />
              <Select value={w.priority} onChange={(e) => setItem(i, { priority: e.target.value })} options={PRIORITIES} placeholder="Priority" />
              <Select className="sm:col-span-2" value={w.visibility} onChange={(e) => setItem(i, { visibility: e.target.value })} options={["internal", "shared"]} placeholder="Visibility" />
              <Input className="sm:col-span-2" placeholder="Labels (comma separated)" value={w.labels} onChange={(e) => setItem(i, { labels: e.target.value })} />
              <Input className="col-span-2 sm:col-span-5" placeholder="Checklist (separate with ;)" value={w.checklist} onChange={(e) => setItem(i, { checklist: e.target.value })} />
              <Button type="button" variant="ghost" onClick={() => setItems(items.filter((_, j) => j !== i))}>
                Remove
              </Button>
            </div>
          ))}
        </div>
      </div>

      <ErrorText error={error} />
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Create template"}
        </Button>
      </div>
    </form>
  );
}

function FromProjectForm({ onDone }: { onDone: () => void }) {
  const projects = useApi<Paged<Project>>("/projects", { limit: 100 });
  const [projectId, setProjectId] = useState("");
  const [name, setName] = useState("");
  const { busy, error, run } = useAction();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api("/templates/from-project", { body: { projectId, name } });
      onDone();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Project">
        <Select
          value={projectId}
          onChange={(e) => {
            setProjectId(e.target.value);
            const p = projects.data?.items.find((x) => x._id === e.target.value);
            if (p && !name) setName(`${p.name} template`);
          }}
          required
          placeholder={projects.loading ? "Loading…" : "Select a project"}
          options={(projects.data?.items ?? []).map((p) => ({ value: p._id, label: `${p.code} · ${p.name}` }))}
        />
      </Field>
      <Field label="Template name">
        <Input value={name} onChange={(e) => setName(e.target.value)} required />
      </Field>
      <ErrorText error={projects.error ?? error} />
      <div className="flex justify-end">
        <Button type="submit" disabled={busy || !projectId}>
          {busy ? "Saving…" : "Create template"}
        </Button>
      </div>
    </form>
  );
}

export default function TemplatesPage() {
  const { can } = useAuth();
  const [projectType, setProjectType] = useState("");
  const [status, setStatus] = useState("active");
  const { data, error, loading, reload } = useApi<Template[]>("/templates", { projectType, status });
  const [viewing, setViewing] = useState<Template | null>(null);
  const [mode, setMode] = useState<"new" | "from-project" | null>(null);
  const [tab, setTab] = useState("projects");

  const done = () => {
    setMode(null);
    reload();
  };

  return (
    <div>
      <PageHeader
        title="Templates"
        description="Reusable project structures, and task checklists you can add to any project."
        actions={
          tab === "projects" &&
          can("template.manage") && (
            <>
              <Button variant="secondary" onClick={() => setMode("from-project")}>
                Create from project
              </Button>
              <Button onClick={() => setMode("new")}>New template</Button>
            </>
          )
        }
      />
      <Tabs tabs={[{ value: "projects", label: "Project templates" }, { value: "tasks", label: "Task templates" }]} value={tab} onChange={setTab} />
      {tab === "tasks" ? (
        <TaskTemplateList />
      ) : (
      <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Select value={projectType} onChange={(e) => setProjectType(e.target.value)} placeholder="All types" options={["product", "service"]} className="w-40" />
        <Select value={status} onChange={(e) => setStatus(e.target.value)} options={["active", "archived"]} className="w-40" />
      </div>
      <ErrorText error={error} />
      {loading ? (
        <Spinner />
      ) : !data?.length ? (
        <Card>
          <Empty text="No templates found" />
        </Card>
      ) : (
        <Table head={["Name", "Type", "Milestones", "Work items", "Status"]}>
          {data.map((t) => (
            <tr key={t._id} className="cursor-pointer hover:bg-surface-2/60" onClick={() => setViewing(t)}>
              <Td>
                <div className="font-medium">{t.name}</div>
                {t.description && <div className="max-w-md truncate text-xs text-muted">{t.description}</div>}
              </Td>
              <Td>{labelize(t.projectType)}</Td>
              <Td className="tabular-nums">{t.milestones?.length ?? 0}</Td>
              <Td className="tabular-nums">{t.workItems?.length ?? 0}</Td>
              <Td>
                <Badge>{t.status}</Badge>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      </>
      )}

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.name ?? "Template"} wide>
        {viewing && <TemplateView id={viewing._id} onChanged={reload} />}
      </Modal>
      <Modal open={mode === "new"} onClose={() => setMode(null)} title="New template" wide>
        {mode === "new" && <TemplateForm onDone={done} />}
      </Modal>
      <Modal open={mode === "from-project"} onClose={() => setMode(null)} title="Create template from project">
        {mode === "from-project" && <FromProjectForm onDone={done} />}
      </Modal>
    </div>
  );
}
