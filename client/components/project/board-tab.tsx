"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, Select, Spinner, TaskCheckbox, cn, formatDate, labelize } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { SaveAsTemplateModal } from "@/components/task-templates";
import { PRIORITIES, refName, type Project, type Sprint, type WorkItem } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";
import { ProgressBar } from "./overview-tab";
import { CreateItemModal, ITEMS_CHANGED, ITEM_TRANSITIONS, useItemsChanged, useProjectMembers } from "./work-items-tab";
import { BlockerModal, type BlockerPayload } from "./blocker-modal";
import { CompleteClientModal, type CompleteClientPayload } from "./complete-client-modal";

const COLUMNS = ["todo", "in_progress", "in_review", "blocked", "done"];
const STATUS_COLUMNS = ["backlog", "todo", "in_progress", "in_review", "blocked", "done"];
const BOARD_STATUSES = [...STATUS_COLUMNS, "rejected"].join(",");
const CREATE_COLUMNS = ["backlog", "todo", "in_progress"];
const MANAGER_ROLES = ["PG", "AM", "PM", "PD"];

type Board = {
  sprint: Sprint;
  columns: Record<string, WorkItem[]>;
  progress: { total: number; done: number; count: number; percent: number };
};

export function BoardTab({ project }: { project: Project }) {
  const [mode, setMode] = useState("status");
  if (project.type !== "product") return <StatusBoard project={project} />;
  return (
    <div className="space-y-4">
      <div className="flex w-fit rounded-lg border border-border bg-surface p-0.5 shadow-xs">
        {[
          { value: "status", label: "Status board" },
          { value: "sprint", label: "Sprint board" },
        ].map((m) => (
          <button
            key={m.value}
            className={cn(
              "cursor-pointer rounded-md px-3 py-1 text-xs font-medium transition-all",
              mode === m.value ? "bg-surface-2 font-semibold text-foreground shadow-xs" : "text-muted hover:text-foreground",
            )}
            onClick={() => setMode(m.value)}
          >
            {m.label}
          </button>
        ))}
      </div>
      {mode === "status" ? <StatusBoard project={project} /> : <SprintBoards project={project} />}
    </div>
  );
}

function SprintBoards({ project }: { project: Project }) {
  const sprints = useApi<Sprint[]>(`/projects/${project._id}/sprints`);
  const [picked, setPicked] = useState("");

  if (sprints.loading) return <Spinner />;
  if (sprints.error) return <ErrorText error={sprints.error} />;
  const list = sprints.data ?? [];
  if (list.length === 0) return <Empty text="No sprints yet. Create one in the Sprints tab." />;

  const fallback = list.find((s) => s.status === "active") ?? list.find((s) => s.status === "planned") ?? list[list.length - 1];
  const sprintId = picked || fallback._id;

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <Select className="w-72" value={sprintId} onChange={(e) => setPicked(e.target.value)} options={list.map((s) => ({ value: s._id, label: `${s.name} (${labelize(s.status)})` }))} />
      </div>
      <SprintBoard key={sprintId} sprintId={sprintId} project={project} />
    </div>
  );
}

function SprintBoard({ sprintId, project }: { sprintId: string; project: Project }) {
  const { data, error, loading, reload } = useApi<Board>(`/sprints/${sprintId}/board`);
  const members = useProjectMembers(project._id);
  const clients = useApi<{ _id: string; name: string }[]>("/clients");
  const { busy, error: moveError, run } = useAction();
  const [blockingItem, setBlockingItem] = useState<WorkItem | null>(null);
  const [completingItem, setCompletingItem] = useState<WorkItem | null>(null);

  useItemsChanged(reload);

  const move = (item: WorkItem, status: string) => {
    if (status === "blocked") {
      setBlockingItem(item);
      return;
    }
    if (status === "done" && (item.clientId || project.clientId)) {
      setCompletingItem(item);
      return;
    }
    run(async () => {
      await api(`/work-items/${item._id}`, { method: "PATCH", body: { status } });
      await reload();
    });
  };

  const handleBlockConfirm = async (payload: BlockerPayload) => {
    if (!blockingItem) return;
    await api(`/work-items/${blockingItem._id}`, {
      method: "PATCH",
      body: { status: "blocked", ...payload },
    });
    setBlockingItem(null);
    await reload();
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
    await reload();
  };

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorText error={error} />;
  if (!data) return null;

  const extra = Object.keys(data.columns).filter((c) => !COLUMNS.includes(c) && data.columns[c].length);
  const clientName = clients.data?.find((c) => c._id === (completingItem?.clientId || project.clientId))?.name;

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-medium">{data.sprint.name}</span>
            <span className="ml-2 text-xs text-muted">
              {formatDate(data.sprint.startDate)} – {formatDate(data.sprint.endDate)}
            </span>
          </div>
          <span className="text-muted tabular-nums">
            {data.progress.done} / {data.progress.total} pts · {data.progress.count} items · {data.progress.percent}%
          </span>
        </div>
        <ProgressBar percent={data.progress.percent} />
        {data.sprint.goal && <p className="mt-2 text-muted">Goal: {data.sprint.goal}</p>}
      </Card>
      <ErrorText error={moveError} />

      <div className="grid gap-3.5 overflow-x-auto pb-4" style={{ gridTemplateColumns: `repeat(${COLUMNS.length + extra.length}, minmax(260px, 1fr))` }}>
        {[...COLUMNS, ...extra].map((col) => {
          const items = data.columns[col] ?? [];
          return (
            <div key={col} className="flex flex-col rounded-2xl bg-surface-2/40 border border-border/70 p-3">
              <div className="mb-2.5 flex items-center justify-between px-1">
                <Badge>{col}</Badge>
                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted tabular-nums">{items.length}</span>
              </div>
              <div className="flex flex-1 flex-col gap-2.5">
                {items.map((item) => (
                  <div key={item._id} className={cn("rounded-2xl border border-border/80 bg-surface p-4 shadow-xs transition-all hover:border-accent/50 hover:shadow-card", busy && "opacity-70")}>
                    <div className="mb-2 flex items-center justify-between gap-2 text-xs text-muted">
                      <div className="flex items-center gap-2 min-w-0">
                        <TaskCheckbox
                          checked={item.status === "done" || item.status === "accepted"}
                          onChange={() => move(item, item.status === "done" ? "todo" : "done")}
                        />
                        <span className="font-mono text-[11px] font-semibold">{item.key}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        {item.clientId && <span className="rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300 px-2 py-0.5 text-[10px] font-semibold">Client</span>}
                        <span className="text-[11px]">{labelize(item.type)}</span>
                      </div>
                    </div>
                    <Link href={`/work-items/${item._id}`} className={cn("mb-2.5 block text-[13.5px] font-semibold text-foreground hover:text-accent transition-colors", item.status === "done" && "line-through text-muted")}>
                      {item.title}
                    </Link>
                    {item.status === "blocked" && item.blockedReason && (
                      <div className="mb-2.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] p-2.5 text-[11.5px] text-amber-900 dark:text-amber-200">
                        <div className="font-semibold">Blocker: {item.blockedReason}</div>
                        {item.blockedByName && <div className="text-[10.5px] text-muted">Awaiting: {item.blockedByName}</div>}
                      </div>
                    )}
                    <div className="mb-2.5 flex flex-wrap items-center gap-1.5 text-xs">
                      {item.priority && <Badge>{item.priority}</Badge>}
                      {item.storyPoints !== undefined && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">{item.storyPoints} pts</span>}
                      <span className="text-muted text-[11.5px]">{refName(item.assigneeId) === "—" ? "Unassigned" : refName(item.assigneeId)}</span>
                    </div>
                    <select
                      className="h-7 w-full cursor-pointer rounded-full border border-border bg-surface px-2.5 text-xs text-muted hover:border-border-strong outline-none"
                      value={item.status}
                      disabled={busy}
                      onChange={(e) => move(item, e.target.value)}
                    >
                      <option value={item.status}>{labelize(item.status)}</option>
                      {(ITEM_TRANSITIONS[item.status] ?? []).map((s) => (
                        <option key={s} value={s}>
                          Move to {labelize(s)}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
                {items.length === 0 && <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border/80 px-2 py-8 text-center text-xs text-muted">No tasks</div>}
              </div>
            </div>
          );
        })}
      </div>

      <BlockerModal
        open={!!blockingItem}
        item={blockingItem}
        members={members}
        onClose={() => setBlockingItem(null)}
        onConfirm={handleBlockConfirm}
        busy={busy}
      />

      <CompleteClientModal
        open={!!completingItem}
        item={completingItem}
        clientName={clientName}
        onClose={() => setCompletingItem(null)}
        onConfirm={handleCompleteConfirm}
        busy={busy}
      />
    </div>
  );
}

export function StatusBoard({ project }: { project: Project }) {
  const { me, can } = useAuth();
  const [limits, setLimits] = useState<Record<string, number>>(project.wipLimits ?? {});
  const [assigneeId, setAssigneeId] = useState("");
  const [dragging, setDragging] = useState<WorkItem | null>(null);
  const [over, setOver] = useState("");
  const [creatingIn, setCreatingIn] = useState("");
  const [editingLimits, setEditingLimits] = useState(false);
  const [blockingItem, setBlockingItem] = useState<WorkItem | null>(null);
  const [completingItem, setCompletingItem] = useState<WorkItem | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [bulkChanges, setBulkChanges] = useState({ status: "", assigneeId: "", priority: "", dueDate: "" });
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const bulk = useAction();

  const members = useProjectMembers(project._id);
  const clients = useApi<{ _id: string; name: string }[]>("/clients");
  const { data, error, loading, reload, setData } = useApi<Paged<WorkItem>>(`/projects/${project._id}/work-items`, { status: BOARD_STATUSES, assigneeId, sort: "-updatedAt", limit: 100 });
  const counts = useApi<{ groups: { _id: string; count: number }[] }>(`/projects/${project._id}/work-items`, { status: BOARD_STATUSES, groupBy: "status" });
  const reloadCounts = counts.reload;
  const { busy, error: moveError, run } = useAction();

  const reloadAll = useCallback(() => {
    reload();
    reloadCounts();
  }, [reload, reloadCounts]);
  useItemsChanged(reloadAll);

  const canManage =
    can("project.settings.manage") || !!me?.bindings.some((b) => MANAGER_ROLES.includes(b.roleCode) && (b.scopeType !== "project" || b.projectId === project._id || b.scopeId === project._id));

  const move = (item: WorkItem, status: string) => {
    if (status === "blocked") {
      setBlockingItem(item);
      return;
    }
    if (status === "done" && (item.clientId || project.clientId)) {
      setCompletingItem(item);
      return;
    }
    if (data) setData({ ...data, items: data.items.map((i) => (i._id === item._id ? { ...i, status } : i)) });
    run(async () => {
      try {
        await api(`/work-items/${item._id}`, { method: "PATCH", body: { status } });
      } finally {
        reloadAll();
      }
    });
  };

  const handleBlockConfirm = async (payload: BlockerPayload) => {
    if (!blockingItem) return;
    try {
      await api(`/work-items/${blockingItem._id}`, {
        method: "PATCH",
        body: { status: "blocked", ...payload },
      });
      setBlockingItem(null);
    } finally {
      reloadAll();
    }
  };

  const handleCompleteConfirm = async (payload: CompleteClientPayload) => {
    if (!completingItem) return;
    try {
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
    } finally {
      reloadAll();
    }
  };

  const drop = (status: string) => {
    const item = dragging;
    setDragging(null);
    setOver("");
    if (item && item.status !== status) move(item, status);
  };

  const togglePick = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const stopSelecting = () => {
    setSelecting(false);
    setPicked([]);
    setBulkChanges({ status: "", assigneeId: "", priority: "", dueDate: "" });
  };
  const applyBulk = () =>
    bulk.run(async () => {
      const changes: Record<string, unknown> = {};
      if (bulkChanges.status) changes.status = bulkChanges.status;
      if (bulkChanges.priority) changes.priority = bulkChanges.priority;
      if (bulkChanges.dueDate) changes.dueDate = bulkChanges.dueDate;
      if (bulkChanges.assigneeId) changes.assigneeId = bulkChanges.assigneeId === "none" ? null : bulkChanges.assigneeId;
      const res = await api<{ updated: number; results: { id: string; status: string; error?: string }[] }>(`/projects/${project._id}/work-items/bulk`, { method: "PATCH", body: { ids: picked, changes } });
      const failed = res.results.filter((r) => r.status === "failed");
      setBulkNotice(`${res.updated} updated${failed.length ? `, ${failed.length} could not be changed: ${[...new Set(failed.map((f) => f.error))].join("; ")}` : ""}`);
      stopSelecting();
      reloadAll();
    });

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorText error={error} />;

  const items = data?.items ?? [];
  const countOf = (status: string) => counts.data?.groups?.find((g) => g._id === status)?.count ?? items.filter((i) => i.status === status).length;
  const columns = countOf("rejected") > 0 ? [...STATUS_COLUMNS, "rejected"] : STATUS_COLUMNS;
  const allowed = (status: string) => !!dragging && dragging.status !== status && (ITEM_TRANSITIONS[dragging.status] ?? []).includes(status);
  const clientName = clients.data?.find((c) => c._id === (completingItem?.clientId || project.clientId))?.name;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select className="w-56" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} options={[{ value: "none", label: "Unassigned" }, ...members.map((m) => ({ value: m._id, label: m.name }))]} placeholder="Any assignee" />
        {data && data.total > items.length && (
          <span className="text-xs text-muted">
            Showing {items.length} most recently updated of {data.total}
          </span>
        )}
        <span className="ml-auto text-xs text-muted">{selecting ? "Click cards to select them" : "Drag cards between columns · click checkbox or menu to transition"}</span>
        <Button variant={selecting ? "accent" : "secondary"} size="sm" onClick={() => (selecting ? stopSelecting() : setSelecting(true))}>
          {selecting ? "Done selecting" : "Select"}
        </Button>
        {canManage && (
          <Button variant="secondary" size="sm" onClick={() => setEditingLimits(true)}>
            Limits
          </Button>
        )}
      </div>
      <ErrorText error={moveError ?? bulk.error} />
      {bulkNotice && (
        <div className="flex items-center justify-between rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-xs font-medium">
          {bulkNotice}
          <button className="cursor-pointer text-muted" onClick={() => setBulkNotice(null)}>
            ✕
          </button>
        </div>
      )}

      <div className="grid gap-3.5 overflow-x-auto pb-4" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(260px, 1fr))` }}>
        {columns.map((col) => {
          const columnItems = items.filter((i) => i.status === col);
          const count = countOf(col);
          const limit = limits[col];
          const exceeded = !!limit && count > limit;
          return (
            <div
              key={col}
              className={cn(
                "flex flex-col rounded-2xl bg-surface-2/40 border border-border/70 p-3 transition-colors",
                over === col && allowed(col) && "bg-surface-2/80 ring-2 ring-accent/60",
                over === col && !allowed(col) && "ring-2 ring-danger/40",
                exceeded && "border-danger/40",
              )}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(col);
              }}
              onDragLeave={() => setOver((prev) => (prev === col ? "" : prev))}
              onDrop={(e) => {
                e.preventDefault();
                drop(col);
              }}
            >
              <div className="mb-2.5 flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <Badge>{col}</Badge>
                  <span className={cn("rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold tabular-nums", limit && count >= limit ? "text-danger bg-danger/10" : "text-muted")} title={limit ? "Items / WIP limit" : undefined}>
                    {limit ? `${count}/${limit}` : count}
                  </span>
                </div>
                {CREATE_COLUMNS.includes(col) && (
                  <button
                    className="flex size-6 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-surface hover:text-foreground transition-colors"
                    title={`Add task to ${labelize(col)}`}
                    onClick={() => setCreatingIn(col)}
                  >
                    +
                  </button>
                )}
              </div>
              <div className="flex flex-1 flex-col gap-2.5">
                {columnItems.map((item) => (
                  <div
                    key={item._id}
                    draggable={!busy && !selecting}
                    onClickCapture={(e) => {
                      if (!selecting) return;
                      e.preventDefault();
                      e.stopPropagation();
                      togglePick(item._id);
                    }}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", item._id);
                      e.dataTransfer.effectAllowed = "move";
                      setDragging(item);
                    }}
                    onDragEnd={() => {
                      setDragging(null);
                      setOver("");
                    }}
                    className={cn(selecting ? "cursor-pointer" : "cursor-grab active:cursor-grabbing", dragging?._id === item._id && "opacity-50")}
                  >
                    <div className={cn("relative rounded-2xl border border-border/80 bg-surface p-4 shadow-xs transition-all hover:border-accent/50 hover:shadow-card", picked.includes(item._id) && "border-accent ring-2 ring-accent/40")}>
                      {selecting && (
                        <span className={cn("absolute -left-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full border-2 text-[11px] font-bold", picked.includes(item._id) ? "border-accent bg-accent text-white" : "border-border-strong bg-surface")}>
                          {picked.includes(item._id) ? "✓" : ""}
                        </span>
                      )}
                      <div className="mb-2 flex items-center justify-between gap-2 text-xs text-muted">
                        <div className="flex items-center gap-2 min-w-0">
                          <TaskCheckbox
                            checked={item.status === "done" || item.status === "accepted"}
                            onChange={() => move(item, item.status === "done" ? "todo" : "done")}
                          />
                          <span className="font-mono text-[11px] font-semibold">{item.key}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          {item.clientId && <span className="rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300 px-2 py-0.5 text-[10px] font-semibold">Client</span>}
                          <span className="text-[11px]">{labelize(item.type)}</span>
                        </div>
                      </div>
                      <Link href={`/work-items/${item._id}`} className={cn("mb-2.5 block text-[13.5px] font-semibold text-foreground hover:text-accent transition-colors", item.status === "done" && "line-through text-muted")} draggable={false}>
                        {item.title}
                      </Link>
                      {item.status === "blocked" && item.blockedReason && (
                        <div className="mb-2.5 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] p-2.5 text-[11.5px] text-amber-900 dark:text-amber-200">
                          <div className="font-semibold">Blocker: {item.blockedReason}</div>
                          {item.blockedByName && <div className="text-[10.5px] text-muted">Awaiting: {item.blockedByName}</div>}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        {item.priority && <Badge>{item.priority}</Badge>}
                        {item.needsReassignment && <Badge tone="red">Needs reassignment</Badge>}
                        <span className="text-muted text-[11.5px]">{refName(item.assigneeId) === "—" ? "Unassigned" : refName(item.assigneeId)}</span>
                        {item.dueDate && <span className="ml-auto text-[11px] text-muted tabular-nums">{formatDate(item.dueDate)}</span>}
                      </div>
                    </div>
                  </div>
                ))}
                {columnItems.length === 0 && (
                  <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border/80 px-2 py-8 text-center text-xs text-muted">
                    No tasks
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {selecting && picked.length > 0 && (
        <div className="sticky bottom-3 z-20 mx-auto flex max-w-4xl flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface/95 px-4 py-3 shadow-pop backdrop-blur">
          <span className="text-sm font-semibold">{picked.length} selected</span>
          <Select className="h-8 w-36 text-xs" value={bulkChanges.status} onChange={(e) => setBulkChanges({ ...bulkChanges, status: e.target.value })} options={columns.filter((c) => c !== "blocked")} placeholder="Move to…" />
          <Select className="h-8 w-40 text-xs" value={bulkChanges.assigneeId} onChange={(e) => setBulkChanges({ ...bulkChanges, assigneeId: e.target.value })} options={[{ value: "none", label: "Unassigned" }, ...members.map((m) => ({ value: m._id, label: m.name }))]} placeholder="Assign to…" />
          <Select className="h-8 w-32 text-xs" value={bulkChanges.priority} onChange={(e) => setBulkChanges({ ...bulkChanges, priority: e.target.value })} options={PRIORITIES} placeholder="Priority…" />
          <label className="flex items-center gap-1 text-xs text-muted">
            Due
            <Input className="h-8 w-36 text-xs" type="date" value={bulkChanges.dueDate} onChange={(e) => setBulkChanges({ ...bulkChanges, dueDate: e.target.value })} />
          </label>
          <Button size="sm" variant="accent" disabled={bulk.busy || !Object.values(bulkChanges).some(Boolean)} onClick={applyBulk}>
            {bulk.busy ? "Applying…" : "Apply"}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setSavingTemplate(true)}>
            Save as template
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPicked([])}>
            Clear
          </Button>
        </div>
      )}
      {savingTemplate && (
        <SaveAsTemplateModal
          ids={picked}
          onClose={() => setSavingTemplate(false)}
          onDone={() => {
            setSavingTemplate(false);
            setBulkNotice("Saved as a task template. Find it under Templates → Task templates.");
          }}
        />
      )}

      {creatingIn && (
        <CreateItemModal
          project={project}
          status={creatingIn}
          onClose={() => setCreatingIn("")}
          onCreated={() => {
            setCreatingIn("");
            window.dispatchEvent(new Event(ITEMS_CHANGED));
          }}
        />
      )}
      {editingLimits && (
        <WipLimitsModal
          project={project}
          limits={limits}
          onClose={() => setEditingLimits(false)}
          onSaved={(next) => {
            setLimits(next);
            setEditingLimits(false);
          }}
        />
      )}

      <BlockerModal
        open={!!blockingItem}
        item={blockingItem}
        members={members}
        onClose={() => setBlockingItem(null)}
        onConfirm={handleBlockConfirm}
        busy={busy}
      />

      <CompleteClientModal
        open={!!completingItem}
        item={completingItem}
        clientName={clientName}
        onClose={() => setCompletingItem(null)}
        onConfirm={handleCompleteConfirm}
        busy={busy}
      />
    </div>
  );
}

function WipLimitsModal({ project, limits, onClose, onSaved }: { project: Project; limits: Record<string, number>; onClose: () => void; onSaved: (limits: Record<string, number>) => void }) {
  const { busy, error, run } = useAction();
  const [form, setForm] = useState<Record<string, string>>(Object.fromEntries(STATUS_COLUMNS.map((c) => [c, limits[c] ? String(limits[c]) : ""])));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const wipLimits = Object.fromEntries(STATUS_COLUMNS.map((c) => [c, Number(form[c] || 0)]));
      const saved = await api<Project>(`/projects/${project._id}`, { method: "PATCH", body: { wipLimits } });
      onSaved(saved.wipLimits ?? Object.fromEntries(Object.entries(wipLimits).filter(([, v]) => v > 0)));
    });
  };

  return (
    <Modal open onClose={onClose} title="WIP limits">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-muted">Moves into a column that has reached its limit are rejected. Leave blank for no limit.</p>
        <div className="grid grid-cols-2 gap-3">
          {STATUS_COLUMNS.map((c) => (
            <Field key={c} label={labelize(c)}>
              <Input type="number" min="0" max="1000" value={form[c]} onChange={(e) => setForm({ ...form, [c]: e.target.value })} />
            </Field>
          ))}
        </div>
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
