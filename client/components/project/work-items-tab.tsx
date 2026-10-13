"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, Select, Spinner, Td, cn, formatDate, labelize } from "@/components/ui";
import { api, download, type Paged } from "@/lib/api";
import { PRIORITIES, PRODUCT_ITEM_TYPES, SERVICE_ITEM_TYPES, WORK_ITEM_STATUSES, refName, type Binding, type Milestone, type Project, type Sprint, type WorkItem } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";

const LIMIT = 25;
const OPEN = "backlog,todo,in_progress,in_review,blocked";

export const ITEM_TRANSITIONS: Record<string, string[]> = {
  backlog: ["todo", "in_progress", "blocked", "cancelled"],
  todo: ["backlog", "in_progress", "blocked", "cancelled"],
  in_progress: ["todo", "in_review", "done", "blocked", "cancelled"],
  in_review: ["in_progress", "done", "blocked", "cancelled"],
  blocked: ["backlog", "todo", "in_progress", "cancelled"],
  done: ["in_progress"],
  cancelled: ["backlog"],
  submitted_to_client: [],
  accepted: [],
};

const ALLOWED_PARENTS: Record<string, Record<string, (string | null)[]>> = {
  product: {
    epic: [null],
    user_story: [null, "epic"],
    feature: [null, "epic"],
    task: [null, "epic", "user_story", "feature"],
    subtask: ["task", "bug"],
    bug: [null, "user_story", "feature"],
  },
  service: {
    deliverable: [null],
    task: [null, "deliverable"],
    subtask: ["task", "bug"],
    bug: [null, "deliverable"],
    client_request: [null],
  },
};

type Member = { _id: string; name: string };
type MemberRow = Binding | { user: { _id: string; name: string }; roleCode: string };

export function useProjectMembers(projectId: string) {
  const { data } = useApi<MemberRow[]>(`/projects/${projectId}/members`);
  const map = new Map<string, Member>();
  for (const row of data ?? []) {
    const u = "user" in row ? row.user : row.userId;
    if (u?._id && !map.has(u._id)) map.set(u._id, { _id: u._id, name: u.name ?? "Unknown" });
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function isOverdue(item: WorkItem) {
  return !!item.dueDate && new Date(item.dueDate) < new Date() && !["done", "cancelled", "accepted"].includes(item.status);
}

export function WorkItemsTab({ project }: { project: Project }) {
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [priority, setPriority] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("-createdAt");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState("");
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const bulk = useAction();
  const exporting = useAction();

  const members = useProjectMembers(project._id);
  const { data, error, loading, reload } = useApi<Paged<WorkItem>>(`/projects/${project._id}/work-items`, { status, type, priority, assigneeId, search, sort, page, limit: LIMIT });

  const types = project.type === "product" ? PRODUCT_ITEM_TYPES : SERVICE_ITEM_TYPES;
  const items = data?.items ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  const filter = (setter: (v: string) => void) => (e: { target: { value: string } }) => {
    setter(e.target.value);
    setPage(1);
    setSelected([]);
  };

  const toggle = (id: string) => setSelected(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  const allChecked = items.length > 0 && items.every((i) => selected.includes(i._id));

  const applyBulk = () => {
    if (!bulkStatus) return;
    let blockedReason: string | undefined;
    if (bulkStatus === "blocked") {
      const reason = prompt("Reason for blocking these items?");
      if (!reason) return;
      blockedReason = reason;
    }
    bulk.run(async () => {
      const res = await api<{ updated: number; results: { id: string; status: string; error?: string }[] }>(`/projects/${project._id}/work-items/bulk`, {
        method: "PATCH",
        body: { ids: selected, changes: { status: bulkStatus, blockedReason } },
      });
      const failed = res.results.filter((r) => r.status === "failed");
      setNotice(`${res.updated} updated${failed.length ? `, ${failed.length} failed: ${[...new Set(failed.map((f) => f.error))].join("; ")}` : ""}`);
      setSelected([]);
      setBulkStatus("");
      reload();
    });
  };

  const exportCsv = () => exporting.run(() => download(`/reports/projects/${project._id}/work-items/export`, `${project.code}-work-items.csv`));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="grid flex-1 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Input placeholder="Search…" value={search} onChange={filter(setSearch)} />
          <Select value={status} onChange={filter(setStatus)} options={[{ value: OPEN, label: "Open" }, ...WORK_ITEM_STATUSES]} placeholder="All statuses" />
          <Select value={type} onChange={filter(setType)} options={types} placeholder="All types" />
          <Select value={priority} onChange={filter(setPriority)} options={PRIORITIES} placeholder="Any priority" />
          <Select value={assigneeId} onChange={filter(setAssigneeId)} options={[{ value: "none", label: "Unassigned" }, ...members.map((m) => ({ value: m._id, label: m.name }))]} placeholder="Any assignee" />
          <Select
            value={sort}
            onChange={filter(setSort)}
            options={[
              { value: "-createdAt", label: "Newest" },
              { value: "createdAt", label: "Oldest" },
              { value: "dueDate", label: "Due date" },
              { value: "priority", label: "Priority" },
              { value: "key", label: "Key" },
              { value: "-updatedAt", label: "Recently updated" },
            ]}
          />
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={exportCsv} disabled={exporting.busy}>
            {exporting.busy ? "Exporting…" : "Export CSV"}
          </Button>
          <Button onClick={() => setCreating(true)}>New item</Button>
        </div>
      </div>

      {selected.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border bg-surface-2/60 px-3 py-2">
          <span className="font-medium">{selected.length} selected</span>
          <Select className="w-44" value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value)} options={WORK_ITEM_STATUSES} placeholder="Change status…" />
          <Button size="sm" onClick={applyBulk} disabled={!bulkStatus || bulk.busy}>
            {bulk.busy ? "Applying…" : "Apply"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
            Clear
          </Button>
        </div>
      )}
      <ErrorText error={exporting.error ?? bulk.error ?? error} />
      {notice && (
        <div className="mb-3 flex items-center justify-between rounded-md border bg-surface px-3 py-2">
          <span>{notice}</span>
          <button className="cursor-pointer text-muted" onClick={() => setNotice(null)}>
            ×
          </button>
        </div>
      )}

      {loading && !data ? (
        <Spinner />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-b bg-surface-2/60 text-xs text-muted">
              <tr>
                <th className="w-8 px-4 py-2.5">
                  <input type="checkbox" checked={allChecked} onChange={() => setSelected(allChecked ? [] : items.map((i) => i._id))} />
                </th>
                {["Key", "Title", "Type", "Status", "Priority", "Assignee", "Due"].map((h) => (
                  <th key={h} className="px-4 py-2.5 font-medium whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((item) => (
                <tr key={item._id} className="hover:bg-surface-2/50">
                  <Td>
                    <input type="checkbox" checked={selected.includes(item._id)} onChange={() => toggle(item._id)} />
                  </Td>
                  <Td className="font-mono text-xs whitespace-nowrap text-muted">{item.key}</Td>
                  <Td>
                    <Link href={`/work-items/${item._id}`} className="hover:text-primary">
                      {item.title}
                    </Link>
                  </Td>
                  <Td className="whitespace-nowrap text-muted">{labelize(item.type)}</Td>
                  <Td>
                    <Badge>{item.status}</Badge>
                  </Td>
                  <Td>{item.priority && <Badge>{item.priority}</Badge>}</Td>
                  <Td className="whitespace-nowrap">{refName(item.assigneeId) === "—" ? <span className="text-muted">Unassigned</span> : refName(item.assigneeId)}</Td>
                  <Td className={cn("whitespace-nowrap", isOverdue(item) && "font-medium text-danger")}>{formatDate(item.dueDate)}</Td>
                </tr>
              ))}
            </tbody>
          </table>
          {items.length === 0 && <Empty text="No work items match these filters" />}
        </Card>
      )}

      {data && data.total > LIMIT && (
        <div className="mt-3 flex items-center justify-between text-muted">
          <span>
            {data.total} items · page {page} of {pages}
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}

      {creating && (
        <CreateItemModal
          project={project}
          members={members}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            reload();
          }}
        />
      )}
    </div>
  );
}

function CreateItemModal({ project, members, onClose, onCreated }: { project: Project; members: Member[]; onClose: () => void; onCreated: () => void }) {
  const product = project.type === "product";
  const types = product ? PRODUCT_ITEM_TYPES : SERVICE_ITEM_TYPES;
  const { busy, error, run } = useAction();
  const [form, setForm] = useState({
    title: "",
    type: "task",
    priority: "medium",
    assigneeId: "",
    dueDate: "",
    estimateHours: "",
    storyPoints: "",
    sprintId: "",
    milestoneId: "",
    parentId: "",
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const parentTypes = (ALLOWED_PARENTS[project.type][form.type] ?? []).filter((t): t is string => !!t);
  const parentRequired = !(ALLOWED_PARENTS[project.type][form.type] ?? [null]).includes(null);
  const parents = useApi<Paged<WorkItem>>(`/projects/${project._id}/work-items`, { type: (product ? ["epic", "user_story", "feature", "task", "bug"] : ["deliverable", "task", "bug"]).join(","), limit: 100, sort: "key" });
  const sprints = useApi<Sprint[]>(product ? `/projects/${project._id}/sprints` : null);
  const milestones = useApi<Milestone[]>(`/projects/${project._id}/milestones`);

  const parentOptions = (parents.data?.items ?? []).filter((p) => parentTypes.includes(p.type)).map((p) => ({ value: p._id, label: `${p.key} · ${p.title}` }));
  const dueRequired = !product && form.type !== "client_request";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api(`/projects/${project._id}/work-items`, {
        body: {
          title: form.title,
          type: form.type,
          priority: form.priority || undefined,
          assigneeId: form.assigneeId || undefined,
          dueDate: form.dueDate || undefined,
          estimateHours: form.estimateHours ? Number(form.estimateHours) : undefined,
          storyPoints: product && form.storyPoints ? Number(form.storyPoints) : undefined,
          sprintId: product && form.sprintId ? form.sprintId : undefined,
          milestoneId: form.milestoneId || undefined,
          parentId: parentTypes.length && form.parentId ? form.parentId : undefined,
        },
      });
      onCreated();
    });
  };

  return (
    <Modal open onClose={onClose} title="New work item" wide>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Title">
          <Input value={form.title} onChange={set("title")} required autoFocus />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Type">
            <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value, parentId: "" })} options={types} />
          </Field>
          <Field label="Priority">
            <Select value={form.priority} onChange={set("priority")} options={PRIORITIES} />
          </Field>
          <Field label="Assignee">
            <Select value={form.assigneeId} onChange={set("assigneeId")} options={members.map((m) => ({ value: m._id, label: m.name }))} placeholder="Unassigned" />
          </Field>
          <Field label={dueRequired ? "Due date" : "Due date (optional)"}>
            <Input type="date" value={form.dueDate} onChange={set("dueDate")} required={dueRequired} />
          </Field>
          <Field label="Estimate (hours)">
            <Input type="number" min="0" step="0.5" value={form.estimateHours} onChange={set("estimateHours")} />
          </Field>
          {product && (
            <Field label="Story points">
              <Input type="number" min="0" value={form.storyPoints} onChange={set("storyPoints")} />
            </Field>
          )}
          {product && (
            <Field label="Sprint">
              <Select value={form.sprintId} onChange={set("sprintId")} options={(sprints.data ?? []).filter((s) => s.status !== "completed").map((s) => ({ value: s._id, label: `${s.name} (${s.status})` }))} placeholder="Backlog" />
            </Field>
          )}
          <Field label="Milestone">
            <Select value={form.milestoneId} onChange={set("milestoneId")} options={(milestones.data ?? []).map((m) => ({ value: m._id, label: m.name }))} placeholder="None" />
          </Field>
          {parentTypes.length > 0 && (
            <Field label={parentRequired ? "Parent" : "Parent (optional)"} hint={`Allowed: ${parentTypes.map(labelize).join(", ")}`}>
              <Select value={form.parentId} onChange={set("parentId")} options={parentOptions} placeholder="None" required={parentRequired} />
            </Field>
          )}
        </div>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? "Creating…" : "Create"}</Button>
        </div>
      </form>
    </Modal>
  );
}
