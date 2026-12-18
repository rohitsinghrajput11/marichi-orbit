"use client";

import { Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Button, ConfirmModal, Empty, ErrorText, Field, Input, Modal, Select, Spinner, TaskCheckbox, Td, Textarea, cn, formatDate, labelize } from "@/components/ui";
import { ExportMenu } from "@/components/export-menu";
import { ExportButton, ImportModal } from "@/components/import-modal";
import { ApplyTemplateModal, SaveAsTemplateModal } from "@/components/task-templates";
import { api, download, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PRIORITIES, PRODUCT_ITEM_TYPES, SERVICE_ITEM_TYPES, WORK_ITEM_STATUSES, refName, type Milestone, type Project, type Sprint, type WorkItem } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";
import { StatusBoard } from "./board-tab";
import { BlockerModal, type BlockerPayload } from "./blocker-modal";
import { CompleteClientModal, type CompleteClientPayload } from "./complete-client-modal";

const LIMIT = 25;
const OPEN = "backlog,todo,in_progress,in_review,blocked";
export const ITEMS_CHANGED = "orbit:work-items-changed";

type SavedView = { _id: string; name: string; userId: string | { _id: string; name: string }; shared: boolean; filters: Record<string, string | boolean>; sort?: string; groupBy?: string };
type BulkResult = { line?: number; row?: number; status: string; key?: string; error?: string; errors?: string[] };

export const ITEM_TRANSITIONS: Record<string, string[]> = {
  backlog: ["todo", "in_progress", "done", "blocked", "cancelled"],
  todo: ["backlog", "in_progress", "done", "blocked", "cancelled"],
  in_progress: ["todo", "in_review", "done", "blocked", "cancelled"],
  in_review: ["in_progress", "done", "blocked", "cancelled"],
  blocked: ["backlog", "todo", "in_progress", "cancelled"],
  done: ["todo", "in_progress"],
  cancelled: ["backlog"],
  rejected: ["in_progress", "cancelled"],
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

type Member = { _id: string; name: string; email?: string };
type PopulatedUser = { _id: string; name?: string; email?: string };
type MemberRow = { user?: PopulatedUser; userId?: PopulatedUser | string; roleCode: string };

export function useProjectMembers(projectId: string) {
  const { data } = useApi<MemberRow[]>(`/projects/${projectId}/members`);
  const map = new Map<string, Member>();
  for (const row of data ?? []) {
    const rawUser = row.user ?? (typeof row.userId === "object" ? row.userId : null);
    if (rawUser?._id && !map.has(rawUser._id)) {
      map.set(rawUser._id, { _id: rawUser._id, name: rawUser.name ?? "Unknown", email: rawUser.email });
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function isOverdue(item: WorkItem) {
  return !!item.dueDate && new Date(item.dueDate) < new Date() && !["done", "cancelled", "accepted"].includes(item.status);
}


export function useItemsChanged(reload: () => void) {
  useEffect(() => {
    window.addEventListener(ITEMS_CHANGED, reload);
    return () => window.removeEventListener(ITEMS_CHANGED, reload);
  }, [reload]);
}

const GROUPS = [
  { value: "status", label: "Group: status" },
  { value: "assigneeId", label: "Group: assignee" },
  { value: "priority", label: "Group: priority" },
  { value: "type", label: "Group: type" },
  { value: "sprintId", label: "Group: sprint" },
  { value: "milestoneId", label: "Group: milestone" },
];

const NO_CHANGES = { status: "", assigneeId: "", priority: "", startDate: "", dueDate: "", sprintId: "", milestoneId: "" };

export function WorkItemsTab({ project }: { project: Project }) {
  const { me } = useAuth();
  const product = project.type === "product";
  const [view, setView] = useState("list");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [priority, setPriority] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [search, setSearch] = useState("");
  const [needsReassignment, setNeedsReassignment] = useState(false);
  const [sort, setSort] = useState("-createdAt");
  const [groupBy, setGroupBy] = useState("");
  const [viewId, setViewId] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [changes, setChanges] = useState(NO_CHANGES);
  const [creating, setCreating] = useState<string | false>(false);
  const [bulkAdding, setBulkAdding] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [usingTemplate, setUsingTemplate] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [savingView, setSavingView] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const bulk = useAction();
  const viewAction = useAction();

  const members = useProjectMembers(project._id);
  const sprints = useApi<Sprint[]>(product ? `/projects/${project._id}/sprints` : null);
  const milestones = useApi<Milestone[]>(`/projects/${project._id}/milestones`);
  const views = useApi<SavedView[]>("/saved-views", { projectId: project._id });
  const { data, error, loading, reload } = useApi<Paged<WorkItem>>(`/projects/${project._id}/work-items`, {
    status,
    type,
    priority,
    assigneeId,
    search,
    sort,
    page,
    limit: LIMIT,
    needsReassignment: needsReassignment || undefined,
  });
  useItemsChanged(reload);

  const types = product ? PRODUCT_ITEM_TYPES : SERVICE_ITEM_TYPES;
  const items = data?.items ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;
  const sprintOptions = (sprints.data ?? []).filter((s) => s.status !== "completed").map((s) => ({ value: s._id, label: s.name }));
  const milestoneOptions = (milestones.data ?? []).map((m) => ({ value: m._id, label: m.name }));
  const memberOptions = [{ value: "none", label: "Unassigned" }, ...members.map((m) => ({ value: m._id, label: m.name }))];
  const currentView = views.data?.find((v) => v._id === viewId);
  const ownView = !!currentView && (typeof currentView.userId === "string" ? currentView.userId : currentView.userId._id) === me?.user._id;

  const reset = () => {
    setPage(1);
    setSelected([]);
  };

  const filter = (setter: (v: string) => void) => (e: { target: { value: string } }) => {
    setter(e.target.value);
    reset();
  };

  const applyView = (id: string) => {
    setViewId(id);
    const v = views.data?.find((x) => x._id === id);
    const f = v?.filters ?? {};
    setStatus(String(f.status ?? ""));
    setType(String(f.type ?? ""));
    setPriority(String(f.priority ?? ""));
    setAssigneeId(String(f.assigneeId ?? ""));
    setSearch(String(f.search ?? ""));
    setNeedsReassignment(!!f.needsReassignment);
    setSort(v?.sort ?? "-createdAt");
    setGroupBy(v?.groupBy ?? "");
    reset();
  };

  const deleteView = () => {
    if (!currentView) return;
    setConfirmDialog({
      title: "Delete view",
      message: `Delete saved view "${currentView.name}"?`,
      confirmLabel: "Delete",
      onConfirm: () => viewAction.run(async () => { await api(`/saved-views/${currentView._id}`, { method: "DELETE" }); setViewId(""); await views.reload(); }),
    });
  };

  const toggle = (id: string) => setSelected(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  const allChecked = items.length > 0 && items.every((i) => selected.includes(i._id));
  const setChange = (key: keyof typeof changes) => (e: { target: { value: string } }) => setChanges({ ...changes, [key]: e.target.value });
  const hasChanges = Object.values(changes).some(Boolean);

  const applyBulk = () => {
    if (!hasChanges) return;
    const body: Record<string, string | null> = {};
    for (const [key, value] of Object.entries(changes)) {
      if (value) body[key] = value === "none" ? null : value;
    }
    if (changes.status === "blocked") {
      const reason = prompt("Reason for blocking these items?");
      if (!reason) return;
      body.blockedReason = reason;
    }
    bulk.run(async () => {
      const res = await api<{ updated: number; results: { id: string; status: string; error?: string }[] }>(`/projects/${project._id}/work-items/bulk`, {
        method: "PATCH",
        body: { ids: selected, changes: body },
      });
      const failed = res.results.filter((r) => r.status === "failed");
      setNotice(`${res.updated} updated${failed.length ? `, ${failed.length} failed: ${[...new Set(failed.map((f) => f.error))].join("; ")}` : ""}`);
      setSelected([]);
      setChanges(NO_CHANGES);
      reload();
    });
  };

  const deleteItem = (item: WorkItem) => {
    setConfirmDialog({
      title: "Delete task",
      message: `Delete "${item.title}"? This cannot be undone.`,
      confirmLabel: "Delete",
      onConfirm: () => bulk.run(async () => { await api(`/work-items/${item._id}`, { method: "DELETE" }); setSelected((s) => s.filter((id) => id !== item._id)); reload(); }),
    });
  };

  const deleteSelected = () => {
    setConfirmDialog({
      title: "Delete tasks",
      message: `Permanently delete ${selected.length} task${selected.length === 1 ? "" : "s"}? This cannot be undone.`,
      confirmLabel: `Delete ${selected.length}`,
      onConfirm: () => bulk.run(async () => { await Promise.all(selected.map((id) => api(`/work-items/${id}`, { method: "DELETE" }))); setSelected([]); reload(); }),
    });
  };

  const groupOf = (item: WorkItem): [string, string] => {
    if (groupBy === "assigneeId") {
      const name = refName(item.assigneeId);
      return name === "—" ? ["", "Unassigned"] : [name, name];
    }
    if (groupBy === "sprintId") return item.sprintId ? [item.sprintId, (sprints.data ?? []).find((s) => s._id === item.sprintId)?.name ?? "Sprint"] : ["", "Backlog"];
    if (groupBy === "milestoneId") return item.milestoneId ? [item.milestoneId, (milestones.data ?? []).find((m) => m._id === item.milestoneId)?.name ?? "Milestone"] : ["", "No milestone"];
    const value = String(item[groupBy as "status" | "priority" | "type"] ?? "");
    return [value, value ? labelize(value) : "None"];
  };
  const orderOf = (key: string) => {
    const order = groupBy === "status" ? WORK_ITEM_STATUSES : groupBy === "priority" ? PRIORITIES : groupBy === "type" ? types : [];
    const index = order.indexOf(key);
    return index === -1 ? order.length : index;
  };
  const groups: { key: string; label: string; items: WorkItem[] }[] = [];
  for (const item of items) {
    const [key, label] = groupBy ? groupOf(item) : ["", ""];
    const group = groups.find((g) => g.key === key);
    if (group) group.items.push(item);
    else groups.push({ key, label, items: [item] });
  }
  if (groupBy) groups.sort((a, b) => orderOf(a.key) - orderOf(b.key) || (a.key ? 0 : 1) - (b.key ? 0 : 1) || a.label.localeCompare(b.label));

  const [confirmDialog, setConfirmDialog] = useState<{ title: string; message: string; confirmLabel: string; onConfirm: () => void } | null>(null);
  const [blockingItem, setBlockingItem] = useState<WorkItem | null>(null);
  const [completingItem, setCompletingItem] = useState<WorkItem | null>(null);
  const clients = useApi<{ _id: string; name: string }[]>("/clients");
  const clientName = clients.data?.find((c) => c._id === (completingItem?.clientId || project.clientId))?.name;

  const changeStatus = (item: WorkItem, nextStatus: string) => {
    if (nextStatus === "blocked") {
      setBlockingItem(item);
      return;
    }
    if (nextStatus === "done" && (item.clientId || project.clientId)) {
      setCompletingItem(item);
      return;
    }
    bulk.run(async () => {
      await api(`/work-items/${item._id}`, { method: "PATCH", body: { status: nextStatus } });
      reload();
    });
  };

  const handleBlockConfirm = async (payload: BlockerPayload) => {
    if (!blockingItem) return;
    await api(`/work-items/${blockingItem._id}`, {
      method: "PATCH",
      body: { status: "blocked", ...payload },
    });
    setBlockingItem(null);
    reload();
  };

  const handleCompleteConfirm = async (payload: CompleteClientPayload) => {
    if (!completingItem) return;
    let deliverableAttachmentId: string | undefined;
    if (payload.file) {
      const formData = new FormData();
      formData.append("file", payload.file);
      formData.append("projectId", project._id);
      formData.append("workItemId", completingItem._id);
      formData.append("visibility", "shared");
      const att = await api<{ _id: string }>("/attachments", { method: "POST", body: formData });
      deliverableAttachmentId = att._id;
    }
    await api(`/work-items/${completingItem._id}`, {
      method: "PATCH",
      body: {
        status: "done",
        clientDeliverableNote: payload.note,
        deliverableAttachmentId,
      },
    });
    setCompletingItem(null);
    reload();
  };

  const toggleComplete = (item: WorkItem) => {
    const isDone = item.status === "done" || item.status === "accepted";
    if (!isDone && (item.clientId || project.clientId)) {
      setCompletingItem(item);
      return;
    }
    const nextStatus = isDone ? "todo" : "done";
    bulk.run(async () => {
      await api(`/work-items/${item._id}`, { method: "PATCH", body: { status: nextStatus } });
      reload();
    });
  };

  const row = (item: WorkItem) => {
    const isDone = item.status === "done" || item.status === "accepted";
    return (
      <tr key={item._id} className={cn("group hover:bg-surface-2/50 transition-colors", isDone && "bg-surface-2/20", isOverdue(item) && !isDone && "bg-danger/[0.03]")}>
        <Td className="w-8">
          <input type="checkbox" checked={selected.includes(item._id)} onChange={() => toggle(item._id)} className="rounded" />
        </Td>
        <Td className="w-7 pl-0 pr-1">
          <TaskCheckbox checked={isDone} onChange={() => toggleComplete(item)} />
        </Td>
        <Td className="font-mono text-xs whitespace-nowrap text-muted">{item.key}</Td>
        <Td>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/work-items/${item._id}`} className={cn("font-medium text-foreground hover:text-accent transition-colors", isDone && "text-muted line-through")}>
              {item.title}
            </Link>
            {item.clientId && <span className="rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300 px-2 py-0.5 text-[10px] font-semibold">Client Task</span>}
            {item.needsReassignment && (
              <Badge tone="red">Needs reassignment</Badge>
            )}
            {item.status === "blocked" && item.blockedReason && (
              <span className="rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 text-[10.5px] font-semibold truncate max-w-xs" title={item.blockedReason}>
                Blocked: {item.blockedReason}
              </span>
            )}
          </div>
        </Td>
        <Td className="whitespace-nowrap text-muted">{labelize(item.type)}</Td>
        <Td>
          <select
            className="h-6 cursor-pointer rounded-full border border-border bg-surface px-2 text-[11.5px] font-medium text-foreground hover:border-border-strong outline-none"
            value={item.status}
            onChange={(e) => changeStatus(item, e.target.value)}
          >
            <option value={item.status}>{labelize(item.status)}</option>
            {(ITEM_TRANSITIONS[item.status] ?? []).map((s) => (
              <option key={s} value={s}>
                {labelize(s)}
              </option>
            ))}
          </select>
        </Td>
        <Td>{item.priority ? <Badge>{item.priority}</Badge> : "—"}</Td>
        <Td className="whitespace-nowrap">
          <select
            className="h-6 cursor-pointer rounded-full border border-border bg-surface px-2 text-[11.5px] font-medium text-foreground hover:border-border-strong outline-none max-w-[130px] truncate"
            value={typeof item.assigneeId === "object" && item.assigneeId !== null ? (item.assigneeId as any)._id : (item.assigneeId as string) ?? ""}
            onChange={(e) => {
              const val = e.target.value;
              bulk.run(async () => {
                await api(`/work-items/${item._id}`, { method: "PATCH", body: { assigneeId: val || null } });
                reload();
              });
            }}
          >
            <option value="">Unassigned</option>
            {members.map((m) => (
              <option key={m._id} value={m._id}>{m.name}</option>
            ))}
          </select>
        </Td>
        <Td className={cn("whitespace-nowrap tabular-nums", isOverdue(item) && !isDone ? "font-semibold text-danger" : "text-muted")}>{formatDate(item.dueDate)}</Td>
        <Td className="w-8 px-2">
          <button
            onClick={() => deleteItem(item)}
            title="Delete task"
            className="opacity-0 group-hover:opacity-100 cursor-pointer rounded p-1 text-muted hover:bg-danger/10 hover:text-danger transition-all"
          >
            <Trash2 className="size-3.5" />
          </button>
        </Td>
      </tr>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-full border border-border bg-surface p-0.5 shadow-xs">
          {["list", "board"].map((v) => (
            <button
              key={v}
              className={cn(
                "cursor-pointer rounded-full px-3.5 py-1 text-xs font-medium transition-all capitalize",
                view === v ? "bg-primary font-semibold text-primary-foreground shadow-xs" : "text-muted hover:text-foreground",
              )}
              onClick={() => setView(v)}
            >
              {v}
            </button>
          ))}
        </div>
        {view === "list" && (
          <>
            <Select className="w-52" value={viewId} onChange={(e) => applyView(e.target.value)} options={(views.data ?? []).map((v) => ({ value: v._id, label: `${v.name}${v.shared ? " (shared)" : ""}` }))} placeholder="Saved views…" />
            <Button variant="secondary" size="sm" className="rounded-full" onClick={() => setSavingView(true)}>
              Save view
            </Button>
            {ownView && (
              <Button variant="ghost" size="sm" className="rounded-full" onClick={deleteView} disabled={viewAction.busy}>
                Delete view
              </Button>
            )}
          </>
        )}
        <div className="ml-auto flex items-center gap-2">
          {view === "list" && (
            <ExportMenu path={`/reports/projects/${project._id}/work-items/export`} fileName={`${project.code}-work-items`} />
          )}
          <ExportButton kind="tasks" projectId={project._id} label="Excel" />
          <Button variant="secondary" size="sm" className="rounded-full" onClick={() => setUsingTemplate(true)}>
            Use template
          </Button>
          <Button variant="secondary" size="sm" className="rounded-full" onClick={() => setSheetOpen(true)}>
            Upload sheet
          </Button>
          <Button variant="secondary" size="sm" className="rounded-full" onClick={() => setBulkAdding(true)}>
            Bulk add
          </Button>
          {!product && (
            <button
              onClick={() => setCreating("deliverable")}
              className="inline-flex h-8 items-center justify-center rounded-full border border-[#f06a6a] px-4 text-xs font-semibold text-[#f06a6a] hover:bg-[#f06a6a]/10 transition-all cursor-pointer"
            >
              + Add deliverable
            </button>
          )}
          <button
            onClick={() => setCreating("task")}
            title="Shortcut: C"
            className="inline-flex h-8 items-center justify-center rounded-full bg-[#f06a6a] px-4 text-xs font-semibold text-white shadow-xs hover:bg-[var(--accent-hover)] transition-all cursor-pointer"
          >
            + Add task
          </button>
        </div>
      </div>

      {view === "board" ? (
        <StatusBoard project={project} />
      ) : (
        <>
          <div className="mb-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-8">
            <Input placeholder="Search…" value={search} onChange={filter(setSearch)} />
            <Select value={status} onChange={filter(setStatus)} options={[{ value: OPEN, label: "Open" }, ...WORK_ITEM_STATUSES]} placeholder="All statuses" />
            <Select value={type} onChange={filter(setType)} options={types} placeholder="All types" />
            <Select value={priority} onChange={filter(setPriority)} options={PRIORITIES} placeholder="Any priority" />
            <Select value={assigneeId} onChange={filter(setAssigneeId)} options={memberOptions} placeholder="Any assignee" />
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
            <Select value={groupBy} onChange={(e) => setGroupBy(e.target.value)} options={GROUPS.filter((g) => product || g.value !== "sprintId")} placeholder="No grouping" />
            <label className="flex h-9 items-center gap-2 rounded-md border px-3 whitespace-nowrap">
              <input
                type="checkbox"
                checked={needsReassignment}
                onChange={(e) => {
                  setNeedsReassignment(e.target.checked);
                  reset();
                }}
              />
              Needs reassignment
            </label>
          </div>

          {selected.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border bg-surface-2/60 px-3 py-2">
              <span className="font-medium">{selected.length} selected</span>
              <Select className="w-36" value={changes.status} onChange={setChange("status")} options={WORK_ITEM_STATUSES} placeholder="Status…" />
              <Select className="w-40" value={changes.assigneeId} onChange={setChange("assigneeId")} options={memberOptions} placeholder="Assignee…" />
              <Select className="w-32" value={changes.priority} onChange={setChange("priority")} options={PRIORITIES} placeholder="Priority…" />
              <label className="flex items-center gap-1 text-xs text-muted">
                Start
                <Input className="w-36" type="date" value={changes.startDate} onChange={setChange("startDate")} />
              </label>
              <label className="flex items-center gap-1 text-xs text-muted">
                Due
                <Input className="w-36" type="date" value={changes.dueDate} onChange={setChange("dueDate")} />
              </label>
              {product && <Select className="w-36" value={changes.sprintId} onChange={setChange("sprintId")} options={[{ value: "none", label: "Backlog" }, ...sprintOptions]} placeholder="Sprint…" />}
              <Select className="w-40" value={changes.milestoneId} onChange={setChange("milestoneId")} options={[{ value: "none", label: "No milestone" }, ...milestoneOptions]} placeholder="Milestone…" />
              <Button size="sm" onClick={applyBulk} disabled={!hasChanges || bulk.busy}>
                {bulk.busy ? "Applying…" : "Apply"}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setSavingTemplate(true)}>
                Save as template
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
                Clear
              </Button>
              <Button size="sm" variant="danger" onClick={deleteSelected} disabled={bulk.busy}>
                <Trash2 className="size-3.5" />
                Delete {selected.length}
              </Button>
            </div>
          )}
          <ErrorText error={bulk.error ?? viewAction.error ?? error} />
          {notice && (
            <div className="mb-3 flex items-center justify-between rounded-md border bg-surface px-3 py-2">
              <span>{notice}</span>
              <button className="cursor-pointer text-muted" onClick={() => setNotice(null)}>
                <X className="size-4" />
              </button>
            </div>
          )}

          {loading && !data ? (
            <Spinner />
          ) : (
            <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="border-b border-border bg-surface-2/60 text-[11px] font-semibold text-muted uppercase tracking-wider">
                    <tr>
                      <th className="w-8 px-4 py-2.5">
                        <input type="checkbox" checked={allChecked} onChange={() => setSelected(allChecked ? [] : items.map((i) => i._id))} className="rounded" />
                      </th>
                      <th className="w-7 px-0 py-2.5"></th>
                      {["Key", "Title", "Type", "Status", "Priority", "Assignee", "Due"].map((h) => (
                        <th key={h} className="px-4 py-2.5 font-semibold whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                      <th className="w-8 px-2 py-2.5" />
                    </tr>
                  </thead>
                  {groups.map((group) => (
                    <tbody key={group.key || "none"} className="divide-y divide-border border-b border-border">
                      {groupBy && (
                        <tr className="bg-surface-2/50">
                          <td colSpan={10} className="px-4 py-2 text-xs font-semibold text-foreground">
                            {group.label} <span className="text-muted font-normal">· {group.items.length} tasks</span>
                          </td>
                        </tr>
                      )}
                      {group.items.map(row)}
                    </tbody>
                  ))}
                </table>
              </div>
              {items.length === 0 && <Empty text="No work items match these filters" />}
            </div>
          )}

          {data && data.total > LIMIT && (
            <div className="mt-3 flex items-center justify-between text-muted">
              <span>
                {data.total} items · page {page} of {pages}
                {groupBy && " · grouped within this page"}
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
        </>
      )}

      {creating && (
        <CreateItemModal
          project={project}
          initialType={typeof creating === "string" ? creating : undefined}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            window.dispatchEvent(new Event(ITEMS_CHANGED));
          }}
        />
      )}
      {usingTemplate && (
        <ApplyTemplateModal
          project={project}
          members={members}
          onClose={() => setUsingTemplate(false)}
          onDone={(n) => {
            setUsingTemplate(false);
            setNotice(`${n} task${n === 1 ? "" : "s"} added from the template`);
            window.dispatchEvent(new Event(ITEMS_CHANGED));
          }}
        />
      )}
      {savingTemplate && (
        <SaveAsTemplateModal
          ids={selected}
          onClose={() => setSavingTemplate(false)}
          onDone={() => {
            setSavingTemplate(false);
            setNotice("Saved as a task template. Find it under Templates → Task templates.");
          }}
        />
      )}
      <ImportModal kind="tasks" projectId={project._id} open={sheetOpen} onClose={() => setSheetOpen(false)} onDone={() => window.dispatchEvent(new Event(ITEMS_CHANGED))} />
      {bulkAdding && <BulkAddModal project={project} onClose={() => setBulkAdding(false)} onDone={() => window.dispatchEvent(new Event(ITEMS_CHANGED))} />}
      {savingView && (
        <SaveViewModal
          projectId={project._id}
          state={{ filters: { status, type, priority, assigneeId, search, needsReassignment }, sort, groupBy }}
          onClose={() => setSavingView(false)}
          onSaved={async (id) => {
            setSavingView(false);
            await views.reload();
            setViewId(id);
          }}
        />
      )}
      <ConfirmModal
        open={!!confirmDialog}
        onClose={() => setConfirmDialog(null)}
        onConfirm={confirmDialog?.onConfirm ?? (() => {})}
        title={confirmDialog?.title ?? ""}
        message={confirmDialog?.message ?? ""}
        confirmLabel={confirmDialog?.confirmLabel ?? "Confirm"}
        danger
      />
      <BlockerModal
        open={!!blockingItem}
        item={blockingItem}
        members={members}
        onClose={() => setBlockingItem(null)}
        onConfirm={handleBlockConfirm}
      />
      <CompleteClientModal
        open={!!completingItem}
        item={completingItem}
        clientName={clientName}
        onClose={() => setCompletingItem(null)}
        onConfirm={handleCompleteConfirm}
      />
    </div>
  );
}

function SaveViewModal({
  projectId,
  state,
  onClose,
  onSaved,
}: {
  projectId: string;
  state: { filters: Record<string, string | boolean>; sort: string; groupBy: string };
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { busy, error, run } = useAction();
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const filters = Object.fromEntries(Object.entries(state.filters).filter(([, v]) => v !== "" && v !== false));
      const view = await api<SavedView>("/saved-views", { body: { name, projectId, filters, sort: state.sort, groupBy: state.groupBy || undefined, shared } });
      onSaved(view._id);
    });
  };

  return (
    <Modal open onClose={onClose} title="Save view">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus maxLength={100} />
        </Field>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
          Share with project members
        </label>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function readFile(file: File) {
  return new Promise<{ csv?: string; xlsx?: string }>((resolve, reject) => {
    const reader = new FileReader();
    const xlsx = file.name.toLowerCase().endsWith(".xlsx");
    reader.onload = () => {
      const result = String(reader.result);
      resolve(xlsx ? { xlsx: result.slice(result.indexOf(",") + 1) } : { csv: result });
    };
    reader.onerror = () => reject(new Error("Could not read the file"));
    if (xlsx) reader.readAsDataURL(file);
    else reader.readAsText(file);
  });
}

function BulkAddModal({ project, onClose, onDone }: { project: Project; onClose: () => void; onDone: () => void }) {
  const { busy, error, run } = useAction();
  const [mode, setMode] = useState("lines");
  const [text, setText] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [results, setResults] = useState<BulkResult[]>([]);
  const [validated, setValidated] = useState(false);
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const clear = () => {
    setResults([]);
    setSummary(null);
    setValidated(false);
  };

  const addLines = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const res = await api<{ created: number; results: BulkResult[] }>(`/projects/${project._id}/work-items/bulk`, {
        body: { lines, defaults: { type: "task", dueDate: dueDate || undefined } },
      });
      setResults(res.results.filter((r) => r.status !== "created"));
      setSummary(`${res.created} of ${lines.length} created`);
      if (res.created) {
        setText("");
        onDone();
      }
    });
  };

  const importFile = (dryRun: boolean) => {
    if (!file) return;
    run(async () => {
      const content = await readFile(file);
      const res = await api<{ total: number; valid: number; invalid: number; results: BulkResult[] }>(`/projects/${project._id}/work-items/import`, { body: { ...content, dryRun } });
      setResults(res.results);
      setValidated(dryRun && res.invalid === 0 && res.total > 0);
      setSummary(dryRun ? `${res.valid} valid, ${res.invalid} invalid of ${res.total} rows` : `${res.results.filter((r) => r.status === "created").length} created, ${res.invalid} failed`);
      if (!dryRun) onDone();
    });
  };

  const ok = (r: BulkResult) => ["created", "valid"].includes(r.status);

  return (
    <Modal open onClose={onClose} title="Bulk add work items" wide>
      <div className="mb-4 flex gap-1 border-b">
        {[
          { value: "lines", label: "Titles" },
          { value: "file", label: "Import CSV / Excel" },
        ].map((t) => (
          <button
            key={t.value}
            className={cn("-mb-px cursor-pointer border-b-2 px-3 py-2", mode === t.value ? "border-accent font-medium" : "border-transparent text-muted")}
            onClick={() => {
              setMode(t.value);
              clear();
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      {mode === "lines" ? (
        <form onSubmit={addLines} className="space-y-4">
          <Field label="Titles" hint="One task per line, up to 200">
            <Textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} required autoFocus />
          </Field>
          <Field label="Due date">
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
          </Field>
          <div className="flex justify-end">
            <Button disabled={busy || lines.length === 0}>{busy ? "Adding…" : `Add ${lines.length} task${lines.length === 1 ? "" : "s"}`}</Button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">File (.csv or .xlsx)</span>
            <Button size="sm" variant="secondary" onClick={() => download("/imports/templates/tasks", "tasks-import-template.xlsx")}>
              Download Template
            </Button>
          </div>
          <Field label="" hint="Columns: title, type, description, priority, assigneeEmail, startDate, dueDate, estimateHours, storyPoints, visibility, key, parentKey">
            <Input
              type="file"
              accept=".csv,.xlsx"
              className="pt-1.5"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                clear();
              }}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={!file || busy} onClick={() => importFile(true)}>
              Validate
            </Button>
            <Button disabled={!file || busy || !validated} onClick={() => importFile(false)}>
              {busy ? "Working…" : "Import"}
            </Button>
          </div>
        </div>
      )}
      <div className="mt-4 space-y-2">
        <ErrorText error={error} />
        {summary && <div className="font-medium">{summary}</div>}
        {results.length > 0 && (
          <div className="max-h-60 overflow-y-auto rounded-md border text-xs">
            {results.map((r, i) => (
              <div key={i} className="flex items-center gap-3 border-b px-3 py-1.5 last:border-b-0">
                <span className="w-14 text-muted">{r.row ? `Row ${r.row}` : `Line ${r.line}`}</span>
                <Badge tone={ok(r) ? "green" : "red"}>{r.status}</Badge>
                <span className={cn(!ok(r) && "text-danger")}>{r.key ?? r.error ?? r.errors?.join("; ")}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

export function CreateItemModal({ project, status, initialType, onClose, onCreated }: { project: Project; status?: string; initialType?: string; onClose: () => void; onCreated: () => void }) {
  const product = project.type === "product";
  const types = product ? PRODUCT_ITEM_TYPES : SERVICE_ITEM_TYPES;
  const members = useProjectMembers(project._id);
  const clients = useApi<{ _id: string; name: string }[]>("/clients");
  const { busy, error, run } = useAction();
  const [form, setForm] = useState({
    title: "",
    description: "",
    type: initialType && types.includes(initialType) ? initialType : "task",
    priority: "medium",
    assigneeId: "",
    startDate: "",
    dueDate: "",
    estimateHours: "",
    storyPoints: "",
    sprintId: "",
    milestoneId: "",
    parentId: "",
    labels: "",
    visibility: "internal",
    billable: "",
    acceptanceCriteria: "",
    clientId: "",
    clientEmail: "",
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const parentTypes = (ALLOWED_PARENTS[project.type][form.type] ?? []).filter((t): t is string => !!t);
  const parentRequired = !(ALLOWED_PARENTS[project.type][form.type] ?? [null]).includes(null);
  const parents = useApi<Paged<WorkItem>>(`/projects/${project._id}/work-items`, { type: (product ? ["epic", "user_story", "feature", "task", "bug"] : ["deliverable", "task", "bug"]).join(","), limit: 500, sort: "key" });
  const sprints = useApi<Sprint[]>(product ? `/projects/${project._id}/sprints` : null);
  const milestones = useApi<Milestone[]>(`/projects/${project._id}/milestones`);

  const parentOptions = (parents.data?.items ?? []).filter((p) => parentTypes.includes(p.type)).map((p) => ({ value: p._id, label: `${p.key} · ${p.title}` }));
  const initial = status && ["backlog", "todo"].includes(status) ? status : undefined;
  const split = (value: string, separator: string) =>
    value
      .split(separator)
      .map((v) => v.trim())
      .filter(Boolean);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const labels = split(form.labels, ",");
      const criteria = split(form.acceptanceCriteria, "\n");
      const created = await api<WorkItem>(`/projects/${project._id}/work-items`, {
        body: {
          title: form.title,
          description: form.description || undefined,
          type: form.type,
          status: initial,
          priority: form.priority || undefined,
          assigneeId: form.assigneeId || undefined,
          startDate: form.startDate || undefined,
          dueDate: form.dueDate || undefined,
          estimateHours: form.estimateHours ? Number(form.estimateHours) : undefined,
          storyPoints: product && form.storyPoints ? Number(form.storyPoints) : undefined,
          sprintId: product && form.sprintId ? form.sprintId : undefined,
          milestoneId: form.milestoneId || undefined,
          parentId: parentTypes.length && form.parentId ? form.parentId : undefined,
          labels: labels.length ? labels : undefined,
          visibility: form.visibility,
          billable: !product && form.billable ? form.billable === "yes" : undefined,
          acceptanceCriteria: criteria.length ? criteria : undefined,
          clientId: form.clientId || undefined,
          clientEmail: form.clientEmail || undefined,
        },
      });
      if (status && !initial) {
        try {
          await api(`/work-items/${created._id}`, { method: "PATCH", body: { status } });
        } catch (err) {
          window.dispatchEvent(new Event(ITEMS_CHANGED));
          throw new Error(`${created.key} was created in To do but could not be moved: ${err instanceof Error ? err.message : "unknown error"}`);
        }
      }
      onCreated();
    });
  };

  return (
    <Modal open onClose={onClose} title={status ? `New work item · ${labelize(status)}` : "New work item"} wide>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Title">
          <Input value={form.title} onChange={set("title")} required autoFocus />
        </Field>
        <Field label="Description (optional)">
          <Textarea value={form.description} onChange={set("description")} />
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
          <Field label="Start date (optional)">
            <Input type="date" value={form.startDate} onChange={set("startDate")} />
          </Field>
          <Field label="Due date">
            <Input type="date" value={form.dueDate} onChange={set("dueDate")} required />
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
          <Field label="Visibility">
            <Select
              value={form.visibility}
              onChange={set("visibility")}
              options={[
                { value: "internal", label: "Internal" },
                { value: "shared", label: "Shared with client" },
              ]}
            />
          </Field>
          <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-3.5 sm:col-span-3">
            <div className="flex items-center gap-2 mb-1">
              <Badge tone="blue" className="text-[10px]">Client Integration</Badge>
              <span className="text-xs font-semibold text-foreground">Include Client on Task</span>
            </div>
            <p className="text-xs text-muted mb-2.5">
              When a client is assigned, completing this task prompts deliverable files/notes and automatically notifies the client on their portal and by email.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Client Organization">
                <Select value={form.clientId} onChange={set("clientId")} options={(clients.data ?? []).map((c) => ({ value: c._id, label: c.name }))} placeholder="Select client..." />
              </Field>
              <Field label="Client Notification Email (optional override)" hint="Default: client company email">
                <Input type="email" placeholder="e.g. client.lead@company.com" value={form.clientEmail} onChange={set("clientEmail")} />
              </Field>
            </div>
          </div>
          {!product && (
            <Field label="Billable">
              <Select
                value={form.billable}
                onChange={set("billable")}
                options={[
                  { value: "yes", label: "Billable" },
                  { value: "no", label: "Non-billable" },
                ]}
                placeholder="Project default"
              />
            </Field>
          )}
          <Field label="Labels" hint="Comma separated">
            <Input value={form.labels} onChange={set("labels")} />
          </Field>
          {parentTypes.length > 0 && (
            <Field label={parentRequired ? "Parent" : "Parent (optional)"} hint={`Allowed: ${parentTypes.map(labelize).join(", ")}`}>
              <Select value={form.parentId} onChange={set("parentId")} options={parentOptions} placeholder="None" required={parentRequired} />
            </Field>
          )}
        </div>
        <Field label="Acceptance criteria (optional)" hint="One per line">
          <Textarea value={form.acceptanceCriteria} onChange={set("acceptanceCriteria")} />
        </Field>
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
