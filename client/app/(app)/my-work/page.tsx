"use client";

import { Square } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BlockedModal } from "../work-items/[id]/work-item-view";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, cn, formatDate, labelize } from "@/components/ui";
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
    <Card className="mb-5 flex flex-wrap items-center gap-4 border-accent/40 bg-accent/5 px-4 py-3">
      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-danger" />
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted">Timer running</div>
        {timer.workItemId ? (
          <Link href={`/work-items/${timer.workItemId._id}`} className="font-medium hover:underline">
            <span className="font-mono text-accent">{timer.workItemId.key}</span> {timer.workItemId.title}
          </Link>
        ) : (
          <span className="font-medium">Work item</span>
        )}
      </div>
      <div className="font-mono text-2xl font-semibold tabular-nums">{elapsed(timer.startedAt, now)}</div>
      <Button variant="danger" onClick={() => setOpen(true)}>
        <Square className="fill-current" /> Stop
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Stop timer">
        <form onSubmit={stop} className="space-y-4">
          <p className="text-muted">The elapsed time is rounded to the nearest 15 minutes and added to your timesheet.</p>
          <Field label="Description (optional)">
            <Input autoFocus value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
          </Field>
          <ErrorText error={action.error} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={action.busy}>{action.busy ? "Stopping…" : "Stop and log"}</Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}

export default function MyWorkPage() {
  const [includeDone, setIncludeDone] = useState(false);
  const [grouped, setGrouped] = useState(true);
  const { data, error, loading, reload } = useApi<WorkItem[]>("/work-items/my-work", { includeDone });
  const [blocking, setBlocking] = useState<string | null>(null);
  const action = useAction();

  const setStatus = (id: string, status: string, blockedReason?: string) =>
    action.run(async () => {
      await api(`/work-items/${id}`, { method: "PATCH", body: { status, blockedReason } });
      await reload();
    });

  const items = data ?? [];
  const statuses = [...ORDER.filter((s) => items.some((i) => i.status === s)), ...[...new Set(items.map((i) => i.status))].filter((s) => !ORDER.includes(s))];
  const groups = grouped ? statuses.map((s) => ({ status: s, items: items.filter((i) => i.status === s) })) : [{ status: "", items }];
  const overdue = items.filter((i) => i.overdue).length;

  return (
    <div>
      <PageHeader
        title="My work"
        description={data ? `${items.length} item${items.length === 1 ? "" : "s"} assigned to you${overdue ? ` · ${overdue} overdue` : ""}` : undefined}
        actions={
          <>
            <label className="flex items-center gap-2 px-2">
              <input type="checkbox" checked={includeDone} onChange={(e) => setIncludeDone(e.target.checked)} />
              Include done
            </label>
            <Button variant="secondary" onClick={() => setGrouped(!grouped)}>
              {grouped ? "Show as list" : "Group by status"}
            </Button>
          </>
        }
      />
      <TimerBanner onStopped={reload} />
      <div className="mb-4 space-y-2">
        <ErrorText error={error} />
        <ErrorText error={action.error} />
      </div>
      {loading && !data ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Card>
          <Empty text="Nothing assigned to you. Enjoy the calm." />
        </Card>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <div key={g.status || "all"}>
              {g.status && (
                <div className="mb-2 flex items-center gap-2">
                  <Badge>{g.status}</Badge>
                  <span className="text-xs text-muted">{g.items.length}</span>
                </div>
              )}
              <Table head={["Key", "Title", "Project", "Type", "Priority", "Due", "Status"]}>
                {g.items.map((i) => {
                  const options = WORK_ITEM_STATUSES.includes(i.status) ? WORK_ITEM_STATUSES : [...WORK_ITEM_STATUSES, i.status];
                  return (
                    <tr key={i._id} className={cn(i.overdue && "bg-danger/5")}>
                      <Td className="font-mono text-xs whitespace-nowrap">
                        <Link href={`/work-items/${i._id}`} className="text-accent hover:underline">
                          {i.key}
                        </Link>
                      </Td>
                      <Td className="max-w-md">
                        <Link href={`/work-items/${i._id}`} className="hover:underline">
                          {i.title}
                        </Link>
                      </Td>
                      <Td className="text-muted">{i.project ?? "—"}</Td>
                      <Td className="text-muted whitespace-nowrap">{labelize(i.type)}</Td>
                      <Td>{i.priority ? <Badge>{i.priority}</Badge> : "—"}</Td>
                      <Td className={cn("whitespace-nowrap", i.overdue ? "font-medium text-danger" : "text-muted")}>{formatDate(i.dueDate)}</Td>
                      <Td>
                        <Select
                          className="h-8 w-36"
                          value={i.status}
                          disabled={action.busy}
                          options={options}
                          onChange={(e) => (e.target.value === "blocked" ? setBlocking(i._id) : setStatus(i._id, e.target.value))}
                        />
                      </Td>
                    </tr>
                  );
                })}
              </Table>
            </div>
          ))}
        </div>
      )}
      <BlockedModal
        open={!!blocking}
        busy={action.busy}
        onClose={() => setBlocking(null)}
        onConfirm={(reason) => {
          const id = blocking;
          setBlocking(null);
          if (id) setStatus(id, "blocked", reason);
        }}
      />
    </div>
  );
}
