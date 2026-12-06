"use client";

import { Activity, AlertTriangle, CalendarOff, Clock, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { Badge, Button, Card, Empty, ErrorText, PageHeader, Spinner, Stat, formatDate, formatDateTime, labelize } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";

type Overview = {
  pendingLeaves: { _id: string; name: string; designation?: string; from: string; to: string; type: string; halfDay: boolean; note?: string; days: number; usedDays: number; entitlement?: number }[];
  pendingTimesheets: { _id: string; name: string; weekStart: string; weekEnd: string; submittedAt?: string }[];
  userCounts: { active: number; invited: number; suspended: number; deactivated: number };
  neverLoggedIn: { _id: string; name: string; email: string; status: string; createdAt: string }[];
  dormant: { _id: string; name: string; email: string; lastLoginAt: string }[];
};

function Section({ title, icon: Icon, children }: { title: string; icon: typeof Users; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 text-muted" />
        {title}
      </h2>
      <Card className="divide-y divide-border overflow-hidden">{children}</Card>
    </div>
  );
}

export default function AdminOverviewPage() {
  const { data, error, loading, reload } = useApi<Overview>("/admin/overview");
  const action = useAction();

  const decideLeave = (leaveId: string, decision: "approved" | "rejected") =>
    action.run(async () => {
      let note: string | undefined;
      if (decision === "rejected") {
        const input = prompt("Reason (optional):");
        if (input === null) return;
        note = input || undefined;
      }
      await api(`/leave/${leaveId}/decision`, { body: { decision, note } });
      await reload();
    });

  if (loading && !data) return <Spinner />;

  const { pendingLeaves = [], pendingTimesheets = [], userCounts = { active: 0, invited: 0, suspended: 0, deactivated: 0 }, neverLoggedIn = [], dormant = [] } = data ?? {};
  const total = userCounts.active + userCounts.invited + userCounts.suspended + userCounts.deactivated;

  return (
    <div className="space-y-6">
      <PageHeader title="Admin overview" description="A snapshot of items waiting for your attention across the organisation." />
      <ErrorText error={error ?? action.error} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat icon={Users} label="Active" value={userCounts.active} />
        <Stat icon={Users} label="Invited" value={<span className={userCounts.invited ? "text-amber-500" : ""}>{userCounts.invited}</span>} />
        <Stat icon={Users} label="Suspended" value={<span className={userCounts.suspended ? "text-danger" : ""}>{userCounts.suspended}</span>} />
        <Stat icon={Users} label="Total users" value={total} />
      </div>

      <Section title={`Pending leave requests (${pendingLeaves.length})`} icon={CalendarOff}>
        {pendingLeaves.length === 0 ? (
          <Empty text="No pending leave requests." />
        ) : (
          pendingLeaves.map((l) => (
            <div key={l._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <span className="font-medium">{l.name}</span>
                {l.designation && <span className="ml-1.5 text-xs text-muted">{l.designation}</span>}
                <div className="text-xs text-muted">
                  {l.halfDay ? "Half day" : `${formatDate(l.from)}${l.from !== l.to ? ` – ${formatDate(l.to)}` : ""}`} · {l.halfDay ? "0.5" : l.days} day{l.days === 1 ? "" : "s"} · {labelize(l.type)}
                  {l.note ? ` · "${l.note}"` : ""}
                </div>
                {l.entitlement !== undefined && (
                  <div className={`text-xs mt-0.5 ${l.usedDays >= l.entitlement ? "text-danger font-medium" : "text-muted"}`}>
                    {l.usedDays} / {l.entitlement} days used this year ({Math.max(0, l.entitlement - l.usedDays)} remaining)
                  </div>
                )}
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="accent" disabled={action.busy} onClick={() => decideLeave(l._id, "approved")}>Approve</Button>
                <Button size="sm" variant="ghost" className="text-danger" disabled={action.busy} onClick={() => decideLeave(l._id, "rejected")}>Decline</Button>
              </div>
            </div>
          ))
        )}
        {pendingLeaves.length > 0 && (
          <div className="px-4 py-2 text-xs text-muted">
            <Link href="/leave" className="hover:text-accent">View all leave →</Link>
          </div>
        )}
      </Section>

      <Section title={`Submitted timesheets waiting for approval (${pendingTimesheets.length})`} icon={Clock}>
        {pendingTimesheets.length === 0 ? (
          <Empty text="No submitted timesheets." />
        ) : (
          pendingTimesheets.map((t) => (
            <div key={t._id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <span className="font-medium">{t.name}</span>
                <div className="text-xs text-muted">
                  {formatDate(t.weekStart)} – {formatDate(t.weekEnd)}
                  {t.submittedAt ? ` · submitted ${formatDateTime(t.submittedAt)}` : ""}
                </div>
              </div>
              <Link href="/timesheets" className="text-xs font-medium text-accent hover:underline">Review →</Link>
            </div>
          ))
        )}
        {pendingTimesheets.length > 0 && (
          <div className="px-4 py-2 text-xs text-muted">
            <Link href="/timesheets" className="hover:text-accent">View all timesheets →</Link>
          </div>
        )}
      </Section>

      <Section title={`Never logged in (${neverLoggedIn.length})`} icon={AlertTriangle}>
        {neverLoggedIn.length === 0 ? (
          <Empty text="All invited users have logged in." />
        ) : (
          neverLoggedIn.map((u) => (
            <div key={u._id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <span className="font-medium">{u.name}</span>
                <span className="ml-1.5 text-xs text-muted">{u.email}</span>
                <div className="text-xs text-muted">Joined {formatDate(u.createdAt)} · <Badge>{u.status}</Badge></div>
              </div>
              <Link href="/people" className="text-xs font-medium text-accent hover:underline">Manage →</Link>
            </div>
          ))
        )}
      </Section>

      <Section title={`Dormant accounts — no login in 30+ days (${dormant.length})`} icon={AlertTriangle}>
        {dormant.length === 0 ? (
          <Empty text="No dormant accounts." />
        ) : (
          dormant.map((u) => (
            <div key={u._id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <span className="font-medium">{u.name}</span>
                <span className="ml-1.5 text-xs text-muted">{u.email}</span>
                <div className="text-xs text-muted">Last login {formatDateTime(u.lastLoginAt)}</div>
              </div>
              <Link href="/people" className="text-xs font-medium text-accent hover:underline">Manage →</Link>
            </div>
          ))
        )}
      </Section>

      <div className="flex flex-wrap gap-3 pt-2">
        <Link href="/admin/activity" className="flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-medium hover:bg-surface-2 transition-colors">
          <Activity className="size-4 text-muted" /> Activity log
        </Link>
        <Link href="/admin/roles" className="flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-medium hover:bg-surface-2 transition-colors">
          <ShieldCheck className="size-4 text-muted" /> Roles & permissions
        </Link>
      </div>
    </div>
  );
}
