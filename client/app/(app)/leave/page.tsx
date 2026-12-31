"use client";

import { CalendarOff, Plus } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, ConfirmModal, Empty, ErrorText, Field, Input, InputModal, Modal, PageHeader, Select, Spinner, Textarea, cn, formatDate, labelize, localToday, toast } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { User } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";

type Leave = {
  _id: string;
  userId: { _id: string; name: string; email: string; designation?: string };
  from: string;
  to: string;
  type: string;
  halfDay: boolean;
  note?: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  days?: number;
  canDecide?: boolean;
  decidedBy?: { name: string };
};

const TYPES = ["vacation", "sick", "personal", "other"];
const TONE: Record<string, string> = { pending: "amber", approved: "green", rejected: "red", cancelled: "gray" };

function RequestModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { can } = useAuth();
  const manager = can("user.update");
  const users = useApi<Paged<User>>(manager ? "/users" : null, { limit: 500, status: "active", isExternal: "false" });
  const today = localToday();
  const [form, setForm] = useState({ from: today, to: today, type: "vacation", halfDay: false, note: "", userId: "" });
  const { busy, error, run } = useAction();

  return (
    <Modal open onClose={onClose} title="Request leave">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await api("/leave", { body: { from: form.from, to: form.halfDay ? form.from : form.to, type: form.type, halfDay: form.halfDay || undefined, note: form.note || undefined, userId: form.userId || undefined } });
            onDone();
          });
        }}
      >
        {manager && (
          <Field label="For" hint="Leave you add for someone else is approved straight away">
            <Select value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })} placeholder="Myself" options={(users.data?.items ?? []).map((u) => ({ value: u._id, label: u.name }))} />
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="From">
            <Input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value, to: e.target.value > form.to ? e.target.value : form.to })} required />
          </Field>
          <Field label="To">
            <Input type="date" value={form.halfDay ? form.from : form.to} min={form.from} disabled={form.halfDay} onChange={(e) => setForm({ ...form, to: e.target.value })} required />
          </Field>
        </div>
        <div className="grid grid-cols-2 items-end gap-3">
          <Field label="Type">
            <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} options={TYPES.map((t) => ({ value: t, label: labelize(t) }))} />
          </Field>
          <label className="flex cursor-pointer items-center gap-2 pb-2 text-sm">
            <input type="checkbox" checked={form.halfDay} onChange={(e) => setForm({ ...form, halfDay: e.target.checked })} />
            Half day
          </label>
        </div>
        <Field label="Note (optional)" hint="Only you, your team lead and admins can see it">
          <Textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </Field>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" disabled={busy}>
            {busy ? "Sending…" : form.userId ? "Add leave" : "Send request"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function LeaveRow({ l, me, onAction, busy }: { l: Leave; me?: string; onAction: (path: string, body?: unknown) => void; busy: boolean }) {
  const mine = l.userId._id === me;
  const range = l.from.slice(0, 10) === l.to.slice(0, 10) ? formatDate(l.from) : `${formatDate(l.from)} – ${formatDate(l.to)}`;
  const [declining, setDeclining] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent">{l.userId.name.slice(0, 1).toUpperCase()}</div>
      <div className="min-w-0 flex-1">
        <div className="font-medium">
          {l.userId.name} {mine && <span className="text-xs font-normal text-muted">(you)</span>}
        </div>
        <div className="text-xs text-muted">
          {range} · {l.halfDay ? "half day" : `${l.days ?? "?"} working day${l.days === 1 ? "" : "s"}`} · {labelize(l.type)}
          {l.note ? ` · "${l.note}"` : ""}
        </div>
      </div>
      <Badge tone={TONE[l.status]}>{l.status}</Badge>
      {l.canDecide && (
        <div className="flex gap-1">
          <Button size="sm" variant="accent" disabled={busy} onClick={() => onAction(`/leave/${l._id}/decision`, { decision: "approved" })}>
            Approve
          </Button>
          <Button size="sm" variant="ghost" className="text-danger" disabled={busy} onClick={() => setDeclining(true)}>
            Decline
          </Button>
        </div>
      )}
      {mine && (l.status === "pending" || (l.status === "approved" && new Date(l.from) > new Date())) && (
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setCancelling(true)}>
          Cancel
        </Button>
      )}
      <InputModal
        open={declining}
        onClose={() => setDeclining(false)}
        onConfirm={(note) => { onAction(`/leave/${l._id}/decision`, { decision: "rejected", note: note || undefined }); setDeclining(false); }}
        title="Decline leave"
        label="Reason (optional)"
        placeholder="Why are you declining this request?"
        confirmLabel="Decline"
      />
      <ConfirmModal
        open={cancelling}
        onClose={() => setCancelling(false)}
        onConfirm={() => onAction(`/leave/${l._id}/cancel`)}
        title="Cancel leave"
        message="Cancel this leave request?"
        confirmLabel="Yes, cancel"
        danger
      />
    </div>
  );
}

export default function LeavePage() {
  const { me } = useAuth();
  const [creating, setCreating] = useState(false);
  const [range, setRange] = useState("upcoming");
  const today = new Date();
  const query =
    range === "upcoming"
      ? { from: localToday(), to: new Date(today.getTime() + 120 * 86400000).toISOString().slice(0, 10) }
      : { from: new Date(today.getTime() - 120 * 86400000).toISOString().slice(0, 10), to: localToday() };
  const { data, error, loading, reload } = useApi<Leave[]>("/leave", query);
  const myLeaveStats = useApi<{ usedDays: number; entitlement?: number }>("/leave/my-stats");
  const action = useAction();
  const act = (path: string, body?: unknown) =>
    action.run(async () => {
      await api(path, { body: body ?? {} });
      await reload();
    });

  const items = data ?? [];
  const pending = items.filter((l) => l.canDecide);
  const rest = items.filter((l) => !l.canDecide);
  const months = [...new Set(rest.map((l) => l.from.slice(0, 7)))];
  const awayToday = items.filter((l) => l.status === "approved" && l.from.slice(0, 10) <= localToday() && l.to.slice(0, 10) >= localToday());

  const stats = myLeaveStats.data;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Leave"
        description="Who's away and when. Approved leave lowers capacity in Workload and pauses time reminders."
        actions={
          <>
            <Select value={range} onChange={(e) => setRange(e.target.value)} options={[{ value: "upcoming", label: "Upcoming" }, { value: "past", label: "Past 4 months" }]} className="w-40" />
            <Button variant="accent" onClick={() => setCreating(true)}>
              <Plus className="size-4" /> Request leave
            </Button>
          </>
        }
      />
      <ErrorText error={error ?? action.error} />

      {stats && (
        <div className="rounded-xl border border-border bg-surface-2/50 px-4 py-3 text-sm">
          <span className="font-medium">Your leave this year: </span>
          <span className={stats.entitlement !== undefined && stats.usedDays > stats.entitlement ? "font-semibold text-danger" : ""}>
            {stats.usedDays} day{stats.usedDays === 1 ? "" : "s"} used
          </span>
          {stats.entitlement !== undefined && (
            <span className="text-muted"> of {stats.entitlement} day{stats.entitlement === 1 ? "" : "s"} entitlement ({Math.max(0, stats.entitlement - stats.usedDays)} remaining)</span>
          )}
        </div>
      )}

      {awayToday.length > 0 && range === "upcoming" && (
        <Card className="flex flex-wrap items-center gap-2 p-4 text-sm">
          <CalendarOff className="size-4 text-muted" />
          <span className="font-medium">Away today:</span>
          {awayToday.map((l) => (
            <span key={l._id} className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs">
              {l.userId.name}
              {l.halfDay ? " (½)" : ""}
            </span>
          ))}
        </Card>
      )}

      {loading && !data ? (
        <Spinner />
      ) : (
        <>
          {pending.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Waiting for your approval ({pending.length})</h3>
              <Card className="divide-y divide-border border-amber-500/30">
                {pending.map((l) => (
                  <LeaveRow key={l._id} l={l} me={me?.user._id} onAction={act} busy={action.busy} />
                ))}
              </Card>
            </div>
          )}
          {rest.length === 0 ? (
            <Card>
              <Empty text={range === "upcoming" ? "No upcoming leave." : "No leave in the last 4 months."} />
            </Card>
          ) : (
            months.map((m) => (
              <div key={m} className="space-y-2">
                <h3 className="text-sm font-semibold">{new Date(`${m}-01T00:00:00Z`).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" })}</h3>
                <Card className={cn("divide-y divide-border")}>
                  {rest
                    .filter((l) => l.from.slice(0, 7) === m)
                    .map((l) => (
                      <LeaveRow key={l._id} l={l} me={me?.user._id} onAction={act} busy={action.busy} />
                    ))}
                </Card>
              </div>
            ))
          )}
        </>
      )}
      {creating && (
        <RequestModal
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            reload();
          }}
        />
      )}
    </div>
  );
}
