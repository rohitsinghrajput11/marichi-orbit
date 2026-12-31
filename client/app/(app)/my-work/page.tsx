"use client";

import { Bookmark, Layers, Play, Square, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BlockerModal, type BlockerPayload } from "@/components/project/blocker-modal";
import { CompleteClientModal, type CompleteClientPayload } from "@/components/project/complete-client-modal";
import { Badge, Button, Card, ConfirmModal, Empty, ErrorText, Field, Input, InputModal, Modal, PageHeader, Select, Spinner, TaskCheckbox, cn, formatDate, toast } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";
import { WORK_ITEM_STATUSES, type WorkItem } from "@/lib/types";

type Timer = { _id: string; startedAt: string; workItemId: { _id: string; key: string; title: string } | null };

type Filters = { preset: string; priority: string; project: string };
type SavedFilter = { _id: string; name: string; filters: Partial<Filters> };

const PRESETS = [
  { value: "all", label: "All" },
  { value: "today", label: "Due today" },
  { value: "week", label: "Due this week" },
  { value: "overdue", label: "Overdue" },
  { value: "waiting", label: "Waiting (client / blocked)" },
  { value: "high", label: "High priority" },
  { value: "review", label: "In review" },
  { value: "nodate", label: "No due date" },
];

function matches(i: WorkItem, f: Filters) {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const due = i.dueDate ? String(i.dueDate).slice(0, 10) : "";
  const weekEnd = new Date(now.getTime() + ((7 - now.getDay()) % 7) * 86400000);
  const weekEndKey = `${weekEnd.getFullYear()}-${String(weekEnd.getMonth() + 1).padStart(2, "0")}-${String(weekEnd.getDate()).padStart(2, "0")}`;
  const open = !["done", "accepted", "cancelled"].includes(i.status);
  if (f.project && i.project !== f.project) return false;
  if (f.priority && !f.priority.split(",").includes(i.priority ?? "")) return false;
  switch (f.preset) {
    case "today":
      return open && due === today;
    case "week":
      return open && !!due && due >= today && due <= weekEndKey;
    case "overdue":
      return !!i.overdue && open;
    case "waiting":
      return ["submitted_to_client", "blocked"].includes(i.status);
    case "high":
      return ["critical", "high"].includes(i.priority ?? "");
    case "review":
      return i.status === "in_review";
    case "nodate":
      return open && !due;
    default:
      return true;
  }
}

const ORDER = ["in_progress", "in_review", "blocked", "rejected", "todo", "backlog", "submitted_to_client", "done", "accepted"];

function elapsed(from: string, now: number) {
  const total = Math.max(0, Math.floor((now - new Date(from).getTime()) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

function TimerBanner({ timer, reload, onStopped }: { timer: Timer | null | undefined; reload: () => Promise<void> | void; onStopped: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState("");
  const action = useAction();

  useEffect(() => {
    if (!timer) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timer]);

  if (!timer) return null;

  const stop = (e: React.FormEvent) => {
    e.preventDefault();
    action.run(async () => {
      await api("/time-logs/timer/stop", { body: { description: description.trim() || undefined } });
      setOpen(false);
      setDescription("");
      await reload();
      onStopped();
    });
  };

  return (
    <div className="sticky top-2 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-accent/30 bg-surface/95 px-4 py-3 shadow-card backdrop-blur sm:gap-4">
      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-accent" />
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Tracking time</div>
        {timer.workItemId ? (
          <Link href={`/work-items/${timer.workItemId._id}`} className="font-medium text-foreground hover:underline">
            <span className="font-mono text-xs text-accent font-semibold">{timer.workItemId.key}</span> {timer.workItemId.title}
          </Link>
        ) : (
          <span className="font-medium text-foreground">Work item</span>
        )}
      </div>
      <div className="font-mono text-xl font-bold tabular-nums text-foreground">{elapsed(timer.startedAt, now)}</div>
      <Button variant="danger" size="sm" onClick={() => setOpen(true)}>
        <Square className="fill-current size-3" /> Stop
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Stop timer & log time">
        <form onSubmit={stop} className="space-y-4">
          <p className="text-xs text-muted">The elapsed time is rounded to the nearest 15 minutes and automatically logged into your timesheet.</p>
          <Field label="Description (optional)">
            <Input autoFocus value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} placeholder="What did you work on?" />
          </Field>
          <ErrorText error={action.error} />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={action.busy}>{action.busy ? "Stopping…" : "Stop and log"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function MyWorkPage() {
  const [includeDone, setIncludeDone] = useState(false);
  const [grouped, setGrouped] = useState(true);
  const { data, error, loading, reload } = useApi<WorkItem[]>("/work-items/my-work", { includeDone });
  const [blockingItem, setBlockingItem] = useState<WorkItem | null>(null);
  const [completingItem, setCompletingItem] = useState<WorkItem | null>(null);
  const [savingFilter, setSavingFilter] = useState(false);
  const [confirmDeleteFilterId, setConfirmDeleteFilterId] = useState<string | null>(null);
  const [confirmTimerSwitch, setConfirmTimerSwitch] = useState<WorkItem | null>(null);
  const clients = useApi<{ _id: string; name: string }[]>("/clients");
  const timer = useApi<Timer | null>("/time-logs/timer");
  const saved = useApi<SavedFilter[]>("/saved-views");
  const [filters, setFilters] = useState<Filters>({ preset: "all", priority: "", project: "" });
  const [activeSaved, setActiveSaved] = useState<string | null>(null);
  const setFilter = (patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setActiveSaved(null);
  };
  const saveFilter = () => setSavingFilter(true);
  const doSaveFilter = (name: string) =>
    action.run(async () => {
      const view = await api<SavedFilter>("/saved-views", { body: { name: name.slice(0, 100), filters: { preset: filters.preset, priority: filters.priority, project: filters.project } } });
      await saved.reload();
      setActiveSaved(view._id);
      toast("Filter saved");
    });
  const removeSaved = (id: string) =>
    action.run(async () => {
      await api(`/saved-views/${id}`, { method: "DELETE" });
      if (activeSaved === id) setActiveSaved(null);
      await saved.reload();
      toast("Filter deleted");
    });
  const action = useAction();

  const doStartTimer = (item: WorkItem) =>
    action.run(async () => {
      if (timer.data) await api("/time-logs/timer/stop", { body: {} });
      await api("/time-logs/timer/start", { body: { workItemId: item._id } });
      await timer.reload();
      await reload();
      toast("Timer started");
    });
  const startTimer = (item: WorkItem) => {
    if (timer.data) { setConfirmTimerSwitch(item); return; }
    doStartTimer(item);
  };

  const setStatus = (id: string, status: string, extra?: Record<string, unknown>) =>
    action.run(async () => {
      await api(`/work-items/${id}`, { method: "PATCH", body: { status, ...extra } });
      await reload();
    });

  const toggleComplete = (item: WorkItem) => {
    const isCompleted = item.status === "done" || item.status === "accepted";
    if (!isCompleted && item.clientId) {
      setCompletingItem(item);
      return;
    }
    const nextStatus = isCompleted ? "todo" : "done";
    setStatus(item._id, nextStatus);
  };

  const handleBlockConfirm = async (payload: BlockerPayload) => {
    if (!blockingItem) return;
    await setStatus(blockingItem._id, "blocked", payload);
    setBlockingItem(null);
  };

  const handleCompleteConfirm = async (payload: CompleteClientPayload) => {
    if (!completingItem) return;
    let deliverableAttachmentId: string | undefined;
    if (payload.file) {
      const formData = new FormData();
      formData.append("file", payload.file);
      formData.append("projectId", completingItem.projectId);
      formData.append("workItemId", completingItem._id);
      formData.append("visibility", "shared");
      const att = await api<{ _id: string }>("/attachments", { method: "POST", body: formData });
      deliverableAttachmentId = att._id;
    }
    await setStatus(completingItem._id, "done", {
      clientDeliverableNote: payload.note,
      deliverableAttachmentId,
    });
    setCompletingItem(null);
  };

  const all = data ?? [];
  const items = all.filter((i) => matches(i, filters));
  const projectNames = [...new Set(all.map((i) => i.project).filter(Boolean))] as string[];
  const statuses = [...ORDER.filter((s) => items.some((i) => i.status === s)), ...[...new Set(items.map((i) => i.status))].filter((s) => !ORDER.includes(s))];
  const groups = grouped ? statuses.map((s) => ({ status: s, items: items.filter((i) => i.status === s) })) : [{ status: "", items }];
  const overdue = all.filter((i) => i.overdue).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My tasks"
        description={data ? `${all.length} task${all.length === 1 ? "" : "s"} assigned to you${overdue ? ` · ${overdue} overdue` : ""}${items.length !== all.length ? ` · showing ${items.length}` : ""}` : undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex cursor-pointer select-none items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground shadow-xs hover:bg-surface-2 transition-colors">
              <input type="checkbox" checked={includeDone} onChange={(e) => setIncludeDone(e.target.checked)} className="rounded" />
              <span>Show completed</span>
            </label>
            <Button variant="secondary" size="sm" onClick={() => setGrouped(!grouped)}>
              <Layers className="size-3.5" />
              <span>{grouped ? "Ungrouped list" : "Group by status"}</span>
            </Button>
          </div>
        }
      />

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.value}
              onClick={() => setFilter({ preset: p.value })}
              className={cn(
                "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                filters.preset === p.value ? "border-accent bg-accent text-white" : "border-border bg-surface text-muted hover:text-foreground"
              )}
            >
              {p.label}
              {p.value !== "all" && data ? <span className="ml-1 opacity-70">{all.filter((i) => matches(i, { ...filters, preset: p.value })).length}</span> : null}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select className="h-8 w-44 text-xs" value={filters.project} onChange={(e) => setFilter({ project: e.target.value })} options={projectNames} placeholder="All projects" />
          <Select
            className="h-8 w-40 text-xs"
            value={filters.priority}
            onChange={(e) => setFilter({ priority: e.target.value })}
            options={[
              { value: "critical,high", label: "Critical & high" },
              { value: "medium", label: "Medium" },
              { value: "low", label: "Low" },
            ]}
            placeholder="Any priority"
          />
          <Button size="sm" variant="ghost" disabled={action.busy} onClick={saveFilter}>
            <Bookmark className="size-3.5" /> Save filter
          </Button>
          {(saved.data ?? []).map((v) => (
            <span key={v._id} className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs", activeSaved === v._id ? "border-accent bg-accent/10 text-accent" : "border-border text-muted")}>
              <button
                className="cursor-pointer font-medium"
                onClick={() => {
                  setFilters({ preset: v.filters.preset ?? "all", priority: v.filters.priority ?? "", project: v.filters.project ?? "" });
                  setActiveSaved(v._id);
                }}
              >
                {v.name}
              </button>
              <button className="cursor-pointer opacity-60 hover:opacity-100" title="Delete filter" onClick={() => setConfirmDeleteFilterId(v._id)}>
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      </div>

      <TimerBanner timer={timer.data} reload={timer.reload} onStopped={reload} />

      <div className="space-y-2">
        <ErrorText error={error} />
        <ErrorText error={action.error} />
      </div>

      {loading && !data ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Card className="p-12 text-center">
          <Empty text={all.length ? "No tasks match this filter." : "Nothing assigned to you right now. Take a deep breath and enjoy the calm."} />
        </Card>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => {
            if (g.items.length === 0) return null;
            return (
              <div key={g.status || "all"} className="space-y-2">
                {g.status && (
                  <div className="flex items-center gap-2 px-1 text-xs font-semibold text-muted uppercase tracking-wider">
                    <Badge>{g.status}</Badge>
                    <span className="text-[11px] font-normal text-muted tabular-nums">({g.items.length})</span>
                  </div>
                )}

                {/* Asana Task List Container */}
                <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
                  <div className="divide-y divide-border">
                    {g.items.map((i) => {
                      const completed = i.status === "done" || i.status === "accepted";
                      const options = WORK_ITEM_STATUSES.includes(i.status) ? WORK_ITEM_STATUSES : [...WORK_ITEM_STATUSES, i.status];
                      return (
                        <div
                          key={i._id}
                          className={cn(
                            "group grid grid-cols-[auto_1fr_auto] items-start gap-x-3 gap-y-2 px-3 py-3 transition-colors hover:bg-surface-2/60 sm:flex sm:flex-nowrap sm:items-center sm:px-4",
                            completed && "bg-surface-2/20",
                            i.overdue && !completed && "bg-danger/[0.03]",
                          )}
                        >
                          <div className="pt-0.5 sm:pt-0">
                            <TaskCheckbox checked={completed} onChange={() => toggleComplete(i)} disabled={action.busy} />
                          </div>

                          <div className="min-w-0 sm:flex sm:flex-1 sm:items-center sm:gap-3">
                            <span className="block font-mono text-[11px] text-muted sm:w-20 sm:shrink-0">{i.key}</span>
                            <Link
                              href={`/work-items/${i._id}`}
                              className={cn(
                                "block text-[14px] font-medium leading-snug text-foreground transition-colors hover:text-accent sm:truncate sm:text-[13.5px]",
                                completed && "text-muted line-through",
                              )}
                            >
                              {i.title}
                            </Link>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 sm:mt-0 sm:shrink-0">
                              {i.project && <span className="max-w-36 truncate rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-muted">{i.project}</span>}
                              {i.clientId && <span className="rounded-full bg-blue-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:text-blue-300">Client Task</span>}
                              {i.status === "blocked" && i.blockedReason && <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">Blocked</span>}
                              {i.priority && <Badge>{i.priority}</Badge>}
                              <span className={cn("text-xs tabular-nums sm:hidden", i.overdue && !completed ? "font-semibold text-danger" : "text-muted")}>{i.dueDate ? `Due ${formatDate(i.dueDate)}` : ""}</span>
                            </div>
                          </div>

                          {!completed ? (
                            <Button
                              size="sm"
                              variant={timer.data?.workItemId?._id === i._id ? "accent" : "ghost"}
                              className="size-9 shrink-0 p-0 sm:size-8"
                              title={timer.data?.workItemId?._id === i._id ? "Timer running" : "Start timer"}
                              aria-label="Start timer"
                              disabled={action.busy || timer.data?.workItemId?._id === i._id}
                              onClick={() => startTimer(i)}
                            >
                              <Play className="size-3.5 fill-current" />
                            </Button>
                          ) : (
                            <span />
                          )}

                          <div className="hidden w-24 shrink-0 text-right text-xs tabular-nums sm:block">
                            {i.dueDate ? <span className={cn(i.overdue && !completed ? "font-semibold text-danger" : "text-muted")}>{formatDate(i.dueDate)}</span> : <span className="text-muted/60">—</span>}
                          </div>

                          <div className="col-span-2 col-start-2 sm:w-32 sm:shrink-0">
                            <Select
                              className="h-9 rounded-lg py-0 text-xs sm:h-7 sm:rounded-md"
                              value={i.status}
                              disabled={action.busy}
                              options={options}
                              onChange={(e) => {
                                const next = e.target.value;
                                if (next === "blocked") setBlockingItem(i);
                                else if (next === "done" && i.clientId) setCompletingItem(i);
                                else setStatus(i._id, next);
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <BlockerModal
        open={!!blockingItem}
        item={blockingItem}
        onClose={() => setBlockingItem(null)}
        onConfirm={handleBlockConfirm}
        busy={action.busy}
      />

      <CompleteClientModal
        open={!!completingItem}
        item={completingItem}
        clientName={clients.data?.find((c) => c._id === completingItem?.clientId)?.name}
        onClose={() => setCompletingItem(null)}
        onConfirm={handleCompleteConfirm}
        busy={action.busy}
      />

      <InputModal
        open={savingFilter}
        onClose={() => setSavingFilter(false)}
        onConfirm={doSaveFilter}
        title="Save filter"
        label="Filter name"
        placeholder={PRESETS.find((p) => p.value === filters.preset)?.label ?? "My filter"}
        defaultValue={PRESETS.find((p) => p.value === filters.preset)?.label ?? ""}
        confirmLabel="Save filter"
      />

      <ConfirmModal
        open={!!confirmDeleteFilterId}
        onClose={() => setConfirmDeleteFilterId(null)}
        onConfirm={() => { if (confirmDeleteFilterId) removeSaved(confirmDeleteFilterId); }}
        title="Delete filter"
        message={`Delete saved filter "${(saved.data ?? []).find((v) => v._id === confirmDeleteFilterId)?.name}"?`}
        confirmLabel="Delete"
        danger
      />

      <ConfirmModal
        open={!!confirmTimerSwitch}
        onClose={() => setConfirmTimerSwitch(null)}
        onConfirm={() => { if (confirmTimerSwitch) doStartTimer(confirmTimerSwitch); }}
        title="Switch timer"
        message={`Stop tracking "${timer.data?.workItemId?.key ?? "current task"}" and start this one? The elapsed time will be logged.`}
        confirmLabel="Switch"
      />
    </div>
  );
}
