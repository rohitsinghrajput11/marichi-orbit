"use client";

import { Layers, Square } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BlockerModal, type BlockerPayload } from "@/components/project/blocker-modal";
import { CompleteClientModal, type CompleteClientPayload } from "@/components/project/complete-client-modal";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, TaskCheckbox, cn, formatDate } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";
import { WORK_ITEM_STATUSES, type WorkItem } from "@/lib/types";

type Timer = { _id: string; startedAt: string; workItemId: { _id: string; key: string; title: string } | null };

const ORDER = ["in_progress", "in_review", "blocked", "rejected", "todo", "backlog", "submitted_to_client", "done", "accepted"];

function elapsed(from: string, now: number) {
  const total = Math.max(0, Math.floor((now - new Date(from).getTime()) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

function TimerBanner({ onStopped }: { onStopped: () => void }) {
  const { data: timer, reload } = useApi<Timer | null>("/time-logs/timer");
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
    <div className="mb-6 flex flex-wrap items-center gap-4 rounded-xl border border-accent/30 bg-accent/5 px-4 py-3 shadow-xs">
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
  const clients = useApi<{ _id: string; name: string }[]>("/clients");
  const action = useAction();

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

  const items = data ?? [];
  const statuses = [...ORDER.filter((s) => items.some((i) => i.status === s)), ...[...new Set(items.map((i) => i.status))].filter((s) => !ORDER.includes(s))];
  const groups = grouped ? statuses.map((s) => ({ status: s, items: items.filter((i) => i.status === s) })) : [{ status: "", items }];
  const overdue = items.filter((i) => i.overdue).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My tasks"
        description={data ? `${items.length} task${items.length === 1 ? "" : "s"} assigned to you${overdue ? ` · ${overdue} overdue` : ""}` : undefined}
        actions={
          <div className="flex items-center gap-2">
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

      <TimerBanner onStopped={reload} />

      <div className="space-y-2">
        <ErrorText error={error} />
        <ErrorText error={action.error} />
      </div>

      {loading && !data ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Card className="p-12 text-center">
          <Empty text="Nothing assigned to you right now. Take a deep breath and enjoy the calm." />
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
                            "group flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2/60",
                            completed && "bg-surface-2/20",
                            i.overdue && !completed && "bg-danger/[0.03]",
                          )}
                        >
                          {/* Circular Asana Check Target */}
                          <TaskCheckbox
                            checked={completed}
                            onChange={() => toggleComplete(i)}
                            disabled={action.busy}
                          />

                          {/* Task Key */}
                          <span className="font-mono text-[11px] text-muted shrink-0 w-20">{i.key}</span>

                          {/* Task Title */}
                          <div className="min-w-0 flex-1">
                            <Link
                              href={`/work-items/${i._id}`}
                              className={cn(
                                "block truncate text-[13.5px] font-medium text-foreground transition-colors hover:text-accent",
                                completed && "text-muted line-through",
                              )}
                            >
                              {i.title}
                            </Link>
                          </div>

                          {/* Project Tag & Badges */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {i.project && (
                              <span className="hidden max-w-36 truncate rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-muted sm:inline">
                                {i.project}
                              </span>
                            )}
                            {i.clientId && (
                              <span className="rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-300 px-2.5 py-0.5 text-[10px] font-semibold">
                                Client Task
                              </span>
                            )}
                            {i.status === "blocked" && i.blockedReason && (
                              <span className="rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 text-[10px] font-semibold">
                                Blocked
                              </span>
                            )}
                          </div>

                          {/* Priority */}
                          <div className="shrink-0">
                            {i.priority ? <Badge>{i.priority}</Badge> : <span className="text-muted text-xs">—</span>}
                          </div>

                          {/* Due Date */}
                          <div className="w-24 shrink-0 text-right text-xs tabular-nums">
                            {i.dueDate ? (
                              <span className={cn(i.overdue && !completed ? "font-semibold text-danger" : "text-muted")}>
                                {formatDate(i.dueDate)}
                              </span>
                            ) : (
                              <span className="text-muted/60">—</span>
                            )}
                          </div>

                          {/* Status Selector Dropdown */}
                          <div className="shrink-0 w-32">
                            <Select
                              className="h-7 py-0 text-xs rounded-md"
                              value={i.status}
                              disabled={action.busy}
                              options={options}
                              onChange={(e) => {
                                const next = e.target.value;
                                if (next === "blocked") {
                                  setBlockingItem(i);
                                } else if (next === "done" && i.clientId) {
                                  setCompletingItem(i);
                                } else {
                                  setStatus(i._id, next);
                                }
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
    </div>
  );
}
