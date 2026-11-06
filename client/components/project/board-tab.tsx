"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, Select, Spinner, cn, formatDate, labelize } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { refName, type Project, type Sprint, type WorkItem } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";
import { ProgressBar } from "./overview-tab";
import { CreateItemModal, ITEMS_CHANGED, ITEM_TRANSITIONS, useItemsChanged, useProjectMembers } from "./work-items-tab";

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
      <SprintBoard key={sprintId} sprintId={sprintId} />
    </div>
  );
}

function SprintBoard({ sprintId }: { sprintId: string }) {
  const { data, error, loading, reload } = useApi<Board>(`/sprints/${sprintId}/board`);
  const { busy, error: moveError, run } = useAction();
  useItemsChanged(reload);

  const move = (item: WorkItem, status: string) => {
    let blockedReason: string | undefined;
    if (status === "blocked") {
      const reason = prompt(`Why is ${item.key} blocked?`);
      if (!reason) return;
      blockedReason = reason;
    }
    const blockedByEmail = status === "blocked" ? prompt("Email of the person who can resolve this blocker (optional):") || undefined : undefined;
    run(async () => {
      await api(`/work-items/${item._id}`, { method: "PATCH", body: { status, blockedReason, blockedByEmail } });
      await reload();
    });
  };

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorText error={error} />;
  if (!data) return null;

  const extra = Object.keys(data.columns).filter((c) => !COLUMNS.includes(c) && data.columns[c].length);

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
                  <div key={item._id} className={cn("rounded-xl border border-border bg-surface p-3.5 shadow-xs transition-all hover:border-accent/50 hover:shadow-card", busy && "opacity-70")}>
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-muted">
                      <span className="font-mono text-[11px] font-medium">{item.key}</span>
                      <span className="text-[11px]">{labelize(item.type)}</span>
                    </div>
                    <Link href={`/work-items/${item._id}`} className="mb-2.5 block text-[13.5px] font-semibold text-foreground hover:text-accent transition-colors">
                      {item.title}
                    </Link>
                    <div className="mb-2.5 flex flex-wrap items-center gap-1.5 text-xs">
                      {item.priority && <Badge>{item.priority}</Badge>}
                      {item.storyPoints !== undefined && <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted">{item.storyPoints} pts</span>}
                      <span className="text-muted text-[11.5px]">{refName(item.assigneeId) === "—" ? "Unassigned" : refName(item.assigneeId)}</span>
                    </div>
                    <select
                      className="h-7 w-full cursor-pointer rounded-lg border border-border bg-surface px-2 text-xs text-muted hover:border-border-strong outline-none"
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
  const members = useProjectMembers(project._id);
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
    let blockedReason: string | undefined;
    if (status === "blocked") {
      const reason = prompt(`Why is ${item.key} blocked?`);
      if (!reason) return;
      blockedReason = reason;
    }
    const blockedByEmail = status === "blocked" ? prompt("Email of the person who can resolve this blocker (optional):") || undefined : undefined;
    if (data) setData({ ...data, items: data.items.map((i) => (i._id === item._id ? { ...i, status } : i)) });
    run(async () => {
      try {
        await api(`/work-items/${item._id}`, { method: "PATCH", body: { status, blockedReason, blockedByEmail } });
      } finally {
        reloadAll();
      }
    });
  };

  const drop = (status: string) => {
    const item = dragging;
    setDragging(null);
    setOver("");
    if (item && item.status !== status) move(item, status);
  };

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorText error={error} />;

  const items = data?.items ?? [];
  const countOf = (status: string) => counts.data?.groups?.find((g) => g._id === status)?.count ?? items.filter((i) => i.status === status).length;
  const columns = countOf("rejected") > 0 ? [...STATUS_COLUMNS, "rejected"] : STATUS_COLUMNS;
  const allowed = (status: string) => !!dragging && dragging.status !== status && (ITEM_TRANSITIONS[dragging.status] ?? []).includes(status);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select className="w-56" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} options={[{ value: "none", label: "Unassigned" }, ...members.map((m) => ({ value: m._id, label: m.name }))]} placeholder="Any assignee" />
        {data && data.total > items.length && (
          <span className="text-xs text-muted">
            Showing {items.length} most recently updated of {data.total}
          </span>
        )}
        <span className="ml-auto text-xs text-muted">Drag cards between columns · press C to add</span>
        {canManage && (
          <Button variant="secondary" size="sm" onClick={() => setEditingLimits(true)}>
            Limits
          </Button>
        )}
      </div>
      <ErrorText error={moveError} />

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
                exceeded && "bg-danger/10 ring-2 ring-danger/50",
                allowed(col) && "ring-2 ring-accent/30",
                over === col && allowed(col) && "bg-accent/10",
              )}
              onDragOver={(e) => {
                if (!allowed(col)) return;
                e.preventDefault();
                if (over !== col) setOver(col);
              }}
              onDragLeave={() => over === col && setOver("")}
              onDrop={(e) => {
                e.preventDefault();
                drop(col);
              }}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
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
                    draggable={!busy}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", item._id);
                      e.dataTransfer.effectAllowed = "move";
                      setDragging(item);
                    }}
                    onDragEnd={() => {
                      setDragging(null);
                      setOver("");
                    }}
                    className={cn("cursor-grab active:cursor-grabbing", dragging?._id === item._id && "opacity-50")}
                  >
                    <div className="rounded-xl border border-border bg-surface p-3.5 shadow-xs transition-all hover:border-accent/50 hover:shadow-card">
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-muted">
                        <span className="font-mono text-[11px] font-medium">{item.key}</span>
                        <span className="text-[11px]">{labelize(item.type)}</span>
                      </div>
                      <Link href={`/work-items/${item._id}`} className="mb-2.5 block text-[13.5px] font-semibold text-foreground hover:text-accent transition-colors" draggable={false}>
                        {item.title}
                      </Link>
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
