"use client";

import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { Fragment, useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, Tabs, Textarea, cn, formatDate, localToday } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import type { Project, User } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";

type Week = { hours: number; percent: number; capacity: number; leaveDays: number; booked: number; bookedPercent: number; bookings: { project?: string; hours: number; status: string }[] };

type Person = {
  userId: string;
  name: string;
  designation?: string;
  capacity: number;
  weeks: Week[];
  openItems: number;
  overdue: number;
  unestimated: number;
  unscheduledHours: number;
  items: { _id: string; key: string; title: string; project?: string; dueDate?: string; estimateHours?: number }[];
};

type Booking = {
  _id: string;
  userId: { _id: string; name: string };
  projectId: { _id: string; code: string; name: string };
  from: string;
  to: string;
  hoursPerWeek: number;
  status: "tentative" | "confirmed";
  note?: string;
  canEdit: boolean;
};

function tone(percent: number) {
  if (percent > 100) return "bg-danger/85 text-white";
  if (percent >= 80) return "bg-amber-400/80 text-foreground";
  if (percent > 0) return "bg-emerald-500/70 text-white";
  return "bg-surface-2 text-muted";
}

function BookingModal({ booking, onClose, onDone }: { booking?: Booking; onClose: () => void; onDone: (warning?: string) => void }) {
  const users = useApi<Paged<User>>("/users", { limit: 500, status: "active", isExternal: "false" });
  const projects = useApi<Paged<Project>>("/projects", { limit: 500 });
  const today = localToday();
  const [form, setForm] = useState(() => ({
    userId: booking?.userId._id ?? "",
    projectId: booking?.projectId._id ?? "",
    from: booking?.from.slice(0, 10) ?? today,
    to: booking?.to.slice(0, 10) ?? new Date(Date.now() + 27 * 86400000).toISOString().slice(0, 10),
    hoursPerWeek: String(booking?.hoursPerWeek ?? 20),
    status: booking?.status ?? "confirmed",
    note: booking?.note ?? "",
  }));
  const { busy, error, run } = useAction();
  const openProjects = (projects.data?.items ?? []).filter((p) => !["completed", "cancelled", "archived"].includes(p.status));

  return (
    <Modal open onClose={onClose} title={booking ? "Edit booking" : "Book someone on a project"}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const body = { ...form, hoursPerWeek: Number(form.hoursPerWeek), note: form.note || undefined };
            const res = booking ? await api<{ warning?: string }>(`/bookings/${booking._id}`, { method: "PATCH", body }) : await api<{ warning?: string }>("/bookings", { body });
            onDone(res.warning);
          });
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Person">
            <Select value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })} required placeholder="Select person" options={(users.data?.items ?? []).map((u) => ({ value: u._id, label: u.name }))} />
          </Field>
          <Field label="Project">
            <Select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} required placeholder="Select project" options={openProjects.map((p) => ({ value: p._id, label: `${p.code} · ${p.name}` }))} />
          </Field>
          <Field label="From">
            <Input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} required />
          </Field>
          <Field label="To">
            <Input type="date" min={form.from} value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} required />
          </Field>
          <Field label="Hours per week" hint="e.g. 20 = half time, 40 = full time">
            <Input type="number" min="0.5" max="80" step="0.5" value={form.hoursPerWeek} onChange={(e) => setForm({ ...form, hoursPerWeek: e.target.value })} required />
          </Field>
          <Field label="Status">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Booking["status"] })} options={[{ value: "confirmed", label: "Confirmed" }, { value: "tentative", label: "Tentative (pencilled in)" }]} />
          </Field>
        </div>
        <Field label="Note (optional)">
          <Textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </Field>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" disabled={busy}>
            {busy ? "Saving…" : "Save booking"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function WorkloadPage() {
  const [weeks, setWeeks] = useState("4");
  const [filter, setFilter] = useState("all");
  const [basis, setBasis] = useState("tasks");
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<Booking | "new" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { data, error, loading, reload } = useApi<{ weeks: string[]; people: Person[] }>("/insights/workload", { weeks });
  const bookings = useApi<Booking[]>("/bookings");
  const action = useAction();

  const pct = (w: Week) => (basis === "tasks" ? w.percent : w.bookedPercent);
  const hrs = (w: Week) => (basis === "tasks" ? w.hours : w.booked);
  const people = (data?.people ?? []).filter((p) => filter === "all" || (filter === "over" ? p.weeks.some((w) => pct(w) > 100) : p.weeks.every((w) => pct(w) < 50)));
  const refresh = async () => {
    await Promise.all([reload(), bookings.reload()]);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Workload"
        description="Who is overloaded or free in the coming weeks, from task estimates or from project bookings, against each person's capacity."
        actions={
          <>
            <Select value={filter} onChange={(e) => setFilter(e.target.value)} options={[{ value: "all", label: "Everyone" }, { value: "over", label: "Overloaded" }, { value: "free", label: "Has free time" }]} className="w-40" />
            <Select value={weeks} onChange={(e) => setWeeks(e.target.value)} options={["2", "4", "6", "8", "12"].map((w) => ({ value: w, label: `Next ${w} weeks` }))} className="w-40" />
            <Button variant="accent" onClick={() => setEditing("new")}>
              <CalendarPlus className="size-4" /> Book someone
            </Button>
          </>
        }
      />
      <Tabs
        tabs={[
          { value: "tasks", label: "From task estimates" },
          { value: "bookings", label: "From bookings", count: bookings.data?.length },
        ]}
        value={basis}
        onChange={setBasis}
      />
      <ErrorText error={error ?? bookings.error ?? action.error} />
      {notice && <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium">{notice}</div>}
      {loading && !data ? (
        <Spinner />
      ) : !people.length ? (
        <Card>
          <Empty text={data?.people.length ? "Nobody matches this filter." : "No people to show."} />
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted">
                <th className="px-4 py-2.5 font-medium">Person</th>
                {data!.weeks.map((w) => (
                  <th key={w} className="px-1.5 py-2.5 text-center font-medium">
                    {formatDate(w)}
                  </th>
                ))}
                <th className="px-4 py-2.5 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {people.map((p) => (
                <Fragment key={p.userId}>
                  <tr className="cursor-pointer hover:bg-surface-2/50" onClick={() => setOpen(open === p.userId ? null : p.userId)}>
                    <td className="px-4 py-2.5">
                      <div className="font-medium">{p.name}</div>
                      <div className="text-xs text-muted">
                        {p.designation ?? "—"} · {p.capacity}h/week
                      </div>
                    </td>
                    {p.weeks.map((w, i) => (
                      <td key={i} className="px-1.5 py-2.5">
                        <div
                          className={cn("mx-auto flex h-9 w-16 flex-col items-center justify-center rounded-lg text-[11px] font-semibold leading-tight", tone(pct(w)))}
                          title={`${hrs(w)}h of ${w.capacity}h available${w.leaveDays ? ` · ${w.leaveDays} day(s) leave` : ""}${w.bookings.length ? `\nBooked: ${w.bookings.map((b) => `${b.project} ${b.hours}h${b.status === "tentative" ? " (tentative)" : ""}`).join(", ")}` : ""}`}
                        >
                          <span>{w.capacity === 0 && hrs(w) === 0 ? "away" : `${pct(w) > 999 ? ">999" : pct(w)}%`}</span>
                          <span className="font-normal opacity-80">{hrs(w)}h{w.leaveDays ? ` · ${w.leaveDays}d off` : ""}</span>
                        </div>
                      </td>
                    ))}
                    <td className="px-4 py-2.5 text-xs text-muted">
                      {basis === "tasks"
                        ? [`${p.openItems} open`, p.overdue && `${p.overdue} overdue`, p.unestimated && `${p.unestimated} without estimate`, p.unscheduledHours && `${p.unscheduledHours}h with no due date`].filter(Boolean).join(" · ")
                        : [...new Set(p.weeks.flatMap((w) => w.bookings.map((b) => b.project)))].filter(Boolean).join(", ") || "Not booked"}
                    </td>
                  </tr>
                  {open === p.userId && (
                    <tr>
                      <td colSpan={data!.weeks.length + 2} className="bg-surface-2/40 px-4 py-3">
                        {p.items.length === 0 ? (
                          <span className="text-xs text-muted">No tasks due in this period.</span>
                        ) : (
                          <div className="grid gap-1.5 sm:grid-cols-2">
                            {p.items.map((i) => (
                              <Link key={i._id} href={`/work-items/${i._id}`} className="flex items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-surface">
                                <span className="font-mono text-muted">{i.key}</span>
                                <span className="flex-1 truncate">{i.title}</span>
                                <span className={cn("text-muted", i.dueDate && new Date(i.dueDate) < new Date() && "font-semibold text-danger")}>{formatDate(i.dueDate)}</span>
                                <span className="w-10 text-right tabular-nums text-muted">{i.estimateHours ? `${i.estimateHours}h` : "—"}</span>
                              </Link>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap gap-4 border-t border-border px-4 py-2.5 text-[11px] text-muted">
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded bg-emerald-500/70" /> under 80%</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded bg-amber-400/80" /> 80–100%</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded bg-danger/85" /> over capacity</span>
            <span>Capacity drops for approved leave and holidays. Click a person to see their upcoming tasks.</span>
          </div>
        </Card>
      )}

      {basis === "bookings" && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Bookings</h3>
          {!bookings.data?.length ? (
            <Card>
              <Empty text="No bookings yet. Use “Book someone” to plan people onto projects weeks ahead." />
            </Card>
          ) : (
            <Card className="divide-y divide-border">
              {bookings.data.map((b) => (
                <div key={b._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                  <span className="font-medium">{b.userId.name}</span>
                  <span className="text-muted">→</span>
                  <Link href={`/projects/${b.projectId._id}`} className="hover:text-accent">
                    <span className="font-mono text-xs text-muted">{b.projectId.code}</span> {b.projectId.name}
                  </Link>
                  <span className="text-xs text-muted">
                    {formatDate(b.from)} – {formatDate(b.to)} · {b.hoursPerWeek}h/week
                  </span>
                  {b.status === "tentative" && <Badge tone="amber">tentative</Badge>}
                  {b.note && <span className="text-xs text-muted">“{b.note}”</span>}
                  {b.canEdit && (
                    <span className="ml-auto flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(b)}>
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" className="text-danger" disabled={action.busy} onClick={() => confirm("Remove this booking?") && action.run(async () => { await api(`/bookings/${b._id}`, { method: "DELETE" }); await refresh(); })}>
                        Remove
                      </Button>
                    </span>
                  )}
                </div>
              ))}
            </Card>
          )}
        </div>
      )}

      {editing && (
        <BookingModal
          booking={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onDone={async (warning) => {
            setEditing(null);
            setBasis("bookings");
            setNotice(warning ? `Saved, but note: ${warning}` : null);
            await refresh();
          }}
        />
      )}
    </div>
  );
}
