"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, Stat, Table, Tabs, Td, Textarea, cn, formatDate, formatDateTime, localToday } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import type { TimeLog, Timesheet, WorkItem } from "@/lib/types";

type QueueRow = { timesheetId: string; user: { _id: string; name: string }; hours: number; projects: string[]; logIds: string[] };
type UnlockRow = QueueRow & { status: string; weekStart: string; weekEnd: string };

const DAY = 24 * 60 * 60 * 1000;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const STATUS_TONE: Record<string, string> = { draft: "gray", submitted: "amber", approved: "green", rejected: "red", partially_approved: "amber" };

function iso(value: number | string) {
  return new Date(value).toISOString().slice(0, 10);
}

function shiftDays(date: string, days: number) {
  return iso(Date.parse(date) + days * DAY);
}

function today() {
  return localToday();
}

function weekLabel(sheet: { weekStart: string; weekEnd: string }) {
  return `${formatDate(sheet.weekStart)} – ${formatDate(sheet.weekEnd)}`;
}

function workItemOf(log: TimeLog) {
  return typeof log.workItemId === "object" ? log.workItemId : null;
}

function projectOf(log: TimeLog) {
  return typeof log.projectId === "object" ? log.projectId : null;
}

const editable = (status: string) => status === "draft" || status === "rejected";

export default function TimesheetsPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState("week");
  const [date, setDate] = useState(today);
  const queue = useApi<QueueRow[]>("/timesheets/approval-queue");
  const showApprovals = can("time.approve") || (!queue.error && (queue.data?.length ?? 0) > 0);

  return (
    <div>
      <PageHeader title="Timesheets" description="Log your hours, submit weekly and review your team's time." />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "week", label: "My week" },
          { value: "history", label: "History" },
          ...(showApprovals && !queue.error ? [{ value: "approvals", label: `Approvals${queue.data?.length ? ` (${queue.data.length})` : ""}` }] : []),
          ...(can("time.unlock") ? [{ value: "unlock", label: "Unlock" }] : []),
        ]}
      />
      {tab === "week" && <MyWeek date={date} setDate={setDate} />}
      {tab === "history" && (
        <History
          onOpen={(weekStart) => {
            setDate(weekStart.slice(0, 10));
            setTab("week");
          }}
        />
      )}
      {tab === "approvals" && <Approvals queue={queue.data} loading={queue.loading} error={queue.error} reload={queue.reload} />}
      {tab === "unlock" && <Unlock />}
    </div>
  );
}

function MyWeek({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const { data: sheet, error, loading, reload } = useApi<Timesheet>("/timesheets/current", { date });
  const [modal, setModal] = useState<{ log?: TimeLog; date: string } | null>(null);
  const action = useAction();

  if (loading && !sheet) return <Spinner />;
  if (!sheet) return <ErrorText error={error} />;

  const logs = sheet.logs ?? [];
  const start = sheet.weekStart.slice(0, 10);
  const days = DAYS.map((label, i) => {
    const day = shiftDays(start, i);
    const dayLogs = logs.filter((l) => l.date.slice(0, 10) === day);
    return { label, day, logs: dayLogs, hours: dayLogs.reduce((s, l) => s + l.hours, 0) };
  });
  const total = sheet.totalHours ?? logs.reduce((s, l) => s + l.hours, 0);
  const billable = logs.filter((l) => l.billable).reduce((s, l) => s + l.hours, 0);
  const canSubmit = editable(sheet.status) && logs.some((l) => editable(l.status));
  const isFuture = start > today();

  const submit = () =>
    action.run(async () => {
      await api(`/timesheets/${sheet._id}/submit`, { method: "POST" });
      await reload();
    });

  const remove = (log: TimeLog) =>
    confirm("Delete this time entry?") &&
    action.run(async () => {
      await api(`/time-logs/${log._id}`, { method: "DELETE" });
      await reload();
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => setDate(shiftDays(start, -7))}>
            <ChevronLeft />
          </Button>
          <div className="min-w-56 text-center font-medium">{weekLabel(sheet)}</div>
          <Button variant="secondary" onClick={() => setDate(shiftDays(start, 7))} disabled={isFuture}>
            <ChevronRight />
          </Button>
          <Button variant="ghost" onClick={() => setDate(today())}>
            This week
          </Button>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setModal({ date: today() >= start && today() <= shiftDays(start, 6) ? today() : start })} disabled={!editable(sheet.status)}>
            + Log time
          </Button>
          <Button onClick={submit} disabled={!canSubmit || action.busy}>
            Submit week
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Total hours" value={`${total}h`} />
        <Stat label="Billable" value={`${billable}h`} />
        <Card className="p-4">
          <div className="text-xs text-muted">Status</div>
          <div className="mt-2">
            <Badge tone={STATUS_TONE[sheet.status]}>{sheet.status === "partially_approved" ? "Partially approved" : sheet.status}</Badge>
          </div>
          {sheet.submittedAt && <div className="mt-1 text-xs text-muted">Submitted {formatDateTime(sheet.submittedAt)}</div>}
        </Card>
      </div>

      <ErrorText error={error ?? action.error} />

      <div className="grid gap-3 md:grid-cols-7">
        {days.map((d) => (
          <Card key={d.day} className={cn("flex min-h-40 flex-col p-2.5", d.day === today() && "border-accent/50")}>
            <div className="mb-2 flex items-baseline justify-between">
              <div>
                <div className="text-xs font-medium">{d.label}</div>
                <div className="text-xs text-muted">{new Date(d.day).toLocaleDateString(undefined, { day: "2-digit", month: "short", timeZone: "UTC" })}</div>
              </div>
              <div className="font-semibold tabular-nums">{d.hours ? `${d.hours}h` : ""}</div>
            </div>
            <div className="flex-1 space-y-1.5">
              {d.logs.map((l) => {
                const wi = workItemOf(l);
                return (
                  <div key={l._id} className={cn("rounded-md border p-1.5 text-xs", l.status === "rejected" && "border-danger/40 bg-danger/5")}>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-accent">{wi?.key ?? "—"}</span>
                      <span className="font-semibold tabular-nums">{l.hours}h</span>
                    </div>
                    <div className="truncate text-muted" title={wi?.title}>
                      {wi?.title}
                    </div>
                    {l.description && <div className="truncate" title={l.description}>{l.description}</div>}
                    {l.rejectionReason && <div className="text-danger">{l.rejectionReason}</div>}
                    <div className="mt-1 flex items-center justify-between">
                      <Badge>{l.status}</Badge>
                      {editable(l.status) && (
                        <span className="flex gap-1">
                          <button className="cursor-pointer text-muted hover:text-foreground" onClick={() => setModal({ log: l, date: d.day })}>
                            Edit
                          </button>
                          <button className="cursor-pointer text-muted hover:text-danger" onClick={() => remove(l)}>
                            <X className="size-4" />
                          </button>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {editable(sheet.status) && d.day <= today() && (
              <button className="mt-2 cursor-pointer rounded-md py-1 text-xs text-muted hover:bg-surface-2 hover:text-foreground" onClick={() => setModal({ date: d.day })}>
                + Add
              </button>
            )}
          </Card>
        ))}
      </div>

      {!!sheet.history?.length && (
        <Card className="p-4">
          <h3 className="mb-2 font-medium">History</h3>
          <ul className="space-y-1 text-muted">
            {sheet.history.map((h, i) => (
              <li key={i}>
                <span className="text-foreground">{h.action}</span> · {formatDateTime(h.at)}
                {h.reason && ` — ${h.reason}`}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {modal && (
        <LogModal
          log={modal.log}
          date={modal.date}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function LogModal({ log, date: initialDate, onClose, onSaved }: { log?: TimeLog; date: string; onClose: () => void; onSaved: () => void }) {
  const items = useApi<WorkItem[]>(log ? null : "/work-items/my-work", { includeDone: true });
  const [workItemId, setWorkItemId] = useState("");
  const [date, setDate] = useState(log ? log.date.slice(0, 10) : initialDate);
  const [hours, setHours] = useState(String(log?.hours ?? 1));
  const [billable, setBillable] = useState(!!log?.billable);
  const [description, setDescription] = useState(log?.description ?? "");
  const action = useAction();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    action.run(async () => {
      const body = { date, hours: Number(hours), billable, description: description.trim() || undefined };
      if (log) await api(`/time-logs/${log._id}`, { method: "PATCH", body });
      else await api("/time-logs", { body: { ...body, workItemId } });
      onSaved();
    });
  };

  const options = (items.data ?? []).map((i) => ({ value: i._id, label: `${i.key} · ${i.title}` }));
  const wi = log ? workItemOf(log) : null;

  return (
    <Modal open onClose={onClose} title={log ? "Edit time entry" : "Log time"}>
      <form onSubmit={submit} className="space-y-4">
        {log ? (
          <div className="rounded-md bg-surface-2 px-3 py-2">
            <span className="font-mono text-accent">{wi?.key}</span> {wi?.title}
          </div>
        ) : (
          <Field label="Work item">
            <Select
              value={workItemId}
              onChange={(e) => {
                setWorkItemId(e.target.value);
                const picked = items.data?.find((i) => i._id === e.target.value);
                setBillable(!!picked?.billable);
              }}
              options={options}
              placeholder={items.loading ? "Loading…" : "Select a work item"}
              required
            />
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label="Hours" hint="In 15 minute steps">
            <Input type="number" min={0.25} max={24} step={0.25} value={hours} onChange={(e) => setHours(e.target.value)} required />
          </Field>
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={billable} onChange={(e) => setBillable(e.target.checked)} />
          Billable
        </label>
        <Field label="Description">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
        </Field>
        <ErrorText error={items.error ?? action.error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={action.busy || (!log && !workItemId)}>{action.busy ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function History({ onOpen }: { onOpen: (weekStart: string) => void }) {
  const { data, error, loading } = useApi<Timesheet[]>("/timesheets");
  if (loading && !data) return <Spinner />;
  return (
    <div className="space-y-3">
      <ErrorText error={error} />
      <Table head={["Week", "Status", "Submitted", ""]} empty={!data?.length}>
        {(data ?? []).map((t) => (
          <tr key={t._id}>
            <Td className="font-medium">{weekLabel(t)}</Td>
            <Td>
              <Badge tone={STATUS_TONE[t.status]}>{t.status === "partially_approved" ? "Partially approved" : t.status}</Badge>
            </Td>
            <Td className="text-muted">{formatDateTime(t.submittedAt)}</Td>
            <Td className="text-right">
              <Button size="sm" variant="secondary" onClick={() => onOpen(t.weekStart)}>
                Open
              </Button>
            </Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

function Approvals({ queue, loading, error, reload }: { queue: QueueRow[] | null; loading: boolean; error: string | null; reload: () => void }) {
  const [open, setOpen] = useState<QueueRow | null>(null);
  if (loading && !queue) return <Spinner />;
  return (
    <div className="space-y-3">
      <ErrorText error={error} />
      {!queue?.length ? (
        <Card>
          <Empty text="No timesheets waiting for your approval" />
        </Card>
      ) : (
        <Table head={["Person", "Projects", "Hours", ""]}>
          {queue.map((q) => (
            <tr key={q.timesheetId}>
              <Td className="font-medium">{q.user?.name ?? "—"}</Td>
              <Td className="text-muted">{q.projects.join(", ")}</Td>
              <Td className="tabular-nums">{q.hours}h</Td>
              <Td className="text-right">
                <Button size="sm" onClick={() => setOpen(q)}>
                  Review
                </Button>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {open && (
        <SheetModal
          row={open}
          onClose={() => setOpen(null)}
          onChanged={reload}
        />
      )}
    </div>
  );
}

function Unlock() {
  const { data, error, loading, reload } = useApi<UnlockRow[]>("/timesheets/unlockable");
  const [open, setOpen] = useState<UnlockRow | null>(null);
  const [unlocking, setUnlocking] = useState<UnlockRow | null>(null);
  const [reason, setReason] = useState("");
  const action = useAction();
  if (loading && !data) return <Spinner />;

  const unlock = () =>
    action.run(async () => {
      await api(`/timesheets/${unlocking!.timesheetId}/unlock`, { body: { reason: reason.trim() } });
      setUnlocking(null);
      setReason("");
      reload();
    });

  return (
    <div className="space-y-3">
      <p className="text-muted">Unlocking returns submitted and approved entries to draft so the owner can correct them. A reason is required and is audited.</p>
      <ErrorText error={error} />
      <Table head={["Person", "Week", "Projects", "Hours", "Status", ""]} empty={!data?.length}>
        {(data ?? []).map((t) => (
          <tr key={t.timesheetId}>
            <Td className="font-medium">{t.user?.name ?? "—"}</Td>
            <Td className="whitespace-nowrap">{weekLabel(t)}</Td>
            <Td className="text-muted">{t.projects.join(", ") || "—"}</Td>
            <Td className="tabular-nums">{t.hours}h</Td>
            <Td>
              <Badge tone={STATUS_TONE[t.status]}>{t.status === "partially_approved" ? "Partially approved" : t.status}</Badge>
            </Td>
            <Td>
              <div className="flex justify-end gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => setOpen(t)}>
                  View
                </Button>
                <Button size="sm" variant="danger" onClick={() => setUnlocking(t)}>
                  Unlock
                </Button>
              </div>
            </Td>
          </tr>
        ))}
      </Table>
      {open && <SheetModal row={open} onClose={() => setOpen(null)} onChanged={reload} />}
      <Modal open={!!unlocking} onClose={() => setUnlocking(null)} title={`Unlock ${unlocking?.user?.name ?? "timesheet"}${unlocking ? ` · ${weekLabel(unlocking)}` : ""}`}>
        <div className="space-y-4">
          <Field label="Reason for unlocking">
            <Textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} minLength={3} maxLength={1000} />
          </Field>
          <ErrorText error={action.error} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setUnlocking(null)}>
              Cancel
            </Button>
            <Button variant="danger" disabled={action.busy || reason.trim().length < 3} onClick={unlock}>
              {action.busy ? "Unlocking…" : "Unlock"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function SheetModal({ row, onClose, onChanged }: { row: QueueRow; onClose: () => void; onChanged: () => void }) {
  const { can } = useAuth();
  const { data: sheet, error, loading, reload } = useApi<Timesheet>(`/timesheets/${row.timesheetId}`);
  const [selected, setSelected] = useState<string[]>([]);
  const [mode, setMode] = useState<"reject" | "unlock" | null>(null);
  const [reason, setReason] = useState("");
  const action = useAction();

  const logs = sheet?.logs ?? [];
  const pending = logs.filter((l) => l.status === "submitted");
  const total = logs.reduce((s, l) => s + l.hours, 0);
  const canUnlock = can("time.unlock") && !!sheet && ["approved", "submitted", "partially_approved"].includes(sheet.status);

  const act = (path: string, body: Record<string, unknown>) =>
    action.run(async () => {
      await api(`/timesheets/${row.timesheetId}/${path}`, { body });
      setSelected([]);
      setMode(null);
      setReason("");
      await reload();
      onChanged();
    });

  const toggle = (id: string) => setSelected(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  const logIds = selected.length ? selected : undefined;

  return (
    <Modal open onClose={onClose} title={`${row.user?.name ?? "Timesheet"}${sheet ? ` · ${weekLabel(sheet)}` : ""}`} wide>
      {loading && !sheet ? (
        <Spinner />
      ) : !sheet ? (
        <ErrorText error={error} />
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <Badge>{sheet.status}</Badge>
            <span className="text-muted">{total}h logged</span>
          </div>
          <div className="max-h-80 overflow-y-auto rounded-md border">
            <table className="w-full text-left">
              <thead className="border-b bg-surface-2/60 text-xs text-muted">
                <tr>
                  <th className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={pending.length > 0 && selected.length === pending.length}
                      onChange={(e) => setSelected(e.target.checked ? pending.map((l) => l._id) : [])}
                    />
                  </th>
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Item</th>
                  <th className="px-3 py-2 font-medium">Hours</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {logs.map((l) => {
                  const wi = workItemOf(l);
                  const project = projectOf(l);
                  return (
                    <tr key={l._id}>
                      <td className="px-3 py-2">
                        {l.status === "submitted" && <input type="checkbox" checked={selected.includes(l._id)} onChange={() => toggle(l._id)} />}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-muted">{formatDate(l.date)}</td>
                      <td className="px-3 py-2">
                        <div>
                          <span className="text-xs text-muted">{project?.code}</span>{" "}
                          {wi ? (
                            <Link href={`/work-items/${wi._id}`} className="hover:underline">
                              <span className="font-mono text-xs text-accent">{wi.key}</span> {wi.title}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </div>
                        {l.description && <div className="text-xs text-muted">{l.description}</div>}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        {l.hours}h{l.billable && <span className="ml-1 text-xs text-muted">$</span>}
                      </td>
                      <td className="px-3 py-2">
                        <Badge>{l.status}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {logs.length === 0 && <Empty text="No time you can review" />}
          </div>

          {mode && (
            <Field label={mode === "reject" ? `Reason for rejecting ${selected.length ? `${selected.length} selected` : "all submitted"} entries` : "Reason for unlocking"}>
              <Textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} minLength={3} maxLength={1000} />
            </Field>
          )}
          <ErrorText error={action.error} />

          <div className="flex flex-wrap justify-between gap-2">
            <div>
              {canUnlock && mode !== "unlock" && (
                <Button variant="ghost" onClick={() => setMode("unlock")}>
                  Unlock…
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {mode ? (
                <>
                  <Button variant="secondary" onClick={() => setMode(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="danger"
                    disabled={action.busy || reason.trim().length < 3}
                    onClick={() => (mode === "reject" ? act("reject", { reason: reason.trim(), logIds }) : act("unlock", { reason: reason.trim() }))}
                  >
                    {mode === "reject" ? "Reject" : "Unlock"}
                  </Button>
                </>
              ) : (
                pending.length > 0 && (
                  <>
                    <Button variant="danger" onClick={() => setMode("reject")} disabled={action.busy}>
                      Reject{selected.length ? ` (${selected.length})` : ""}
                    </Button>
                    <Button onClick={() => act("approve", { logIds })} disabled={action.busy}>
                      {selected.length ? `Approve ${selected.length} selected` : "Approve all"}
                    </Button>
                  </>
                )
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
