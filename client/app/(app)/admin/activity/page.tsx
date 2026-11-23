"use client";

import { AlertTriangle, Download, KeyRound, LogIn, ShieldCheck, Users } from "lucide-react";
import { useState } from "react";
import { Badge, Card, Empty, ErrorText, PageHeader, Select, Spinner, Stat, Table, Td, formatDateTime, labelize } from "@/components/ui";
import { useApi } from "@/lib/use-api";

type Person = { name: string; email: string } | undefined;

type Activity = {
  days: number;
  totals: { logins: number; failedLogins: number; activeUsers: number; activeSessions: number; exports: number; lockedAccounts: number; mfaPercent: number; pendingInvites: number; dormant: number };
  series: { date: string; logins: number; failed: number; users: number }[];
  failedByUser: { user: Person; count: number; last: string; ips: string[] }[];
  recentFailed: { user: Person; ip?: string; at: string }[];
  recentLogins: { user: Person; ip?: string; at: string; method: string }[];
  exports: { user: Person; action: string; kind?: string; rows?: number; format?: string; at: string }[];
  lockedUsers: { name: string; email: string; until: string }[];
};

function Chart({ series }: { series: Activity["series"] }) {
  const max = Math.max(1, ...series.map((d) => d.logins + d.failed));
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between text-xs">
        <span className="font-medium">Sign-ins per day</span>
        <span className="flex gap-3 text-muted">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-accent" /> successful</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-danger" /> failed</span>
        </span>
      </div>
      <div className="flex h-36 items-end gap-[3px]">
        {series.map((d) => (
          <div key={d.date} className="group relative flex h-full flex-1 flex-col justify-end" title={`${d.date}: ${d.logins} sign-ins by ${d.users} people, ${d.failed} failed`}>
            <div className="w-full rounded-t-sm bg-danger/80" style={{ height: `${(d.failed / max) * 100}%` }} />
            <div className="w-full rounded-t-sm bg-accent/80" style={{ height: `${(d.logins / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[10.5px] text-muted">
        <span>{series[0]?.date}</span>
        <span>{series[series.length - 1]?.date}</span>
      </div>
    </Card>
  );
}

const who = (p: Person) => (p ? `${p.name} (${p.email})` : "Unknown user");

export default function ActivityPage() {
  const [days, setDays] = useState("30");
  const { data, error, loading } = useApi<Activity>("/insights/activity", { days });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Activity"
        description="Sign-ins, failed attempts, locked accounts and data exports across your organization."
        actions={<Select value={days} onChange={(e) => setDays(e.target.value)} options={["7", "30", "90"].map((d) => ({ value: d, label: `Last ${d} days` }))} className="w-36" />}
      />
      <ErrorText error={error && /permission/i.test(error) ? "You need audit access to see activity." : error} />
      {loading && !data ? (
        <Spinner />
      ) : !data ? null : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat icon={LogIn} label="Sign-ins" value={data.totals.logins} sub={`${data.totals.activeUsers} people · ${data.totals.activeSessions} active sessions`} />
            <Stat icon={AlertTriangle} label="Failed sign-ins" value={data.totals.failedLogins} sub={`${data.totals.lockedAccounts} account${data.totals.lockedAccounts === 1 ? "" : "s"} locked now`} />
            <Stat icon={ShieldCheck} label="2FA adoption" value={`${data.totals.mfaPercent}%`} sub="of active internal users" />
            <Stat icon={Download} label="Exports" value={data.totals.exports} sub={`${data.totals.pendingInvites} pending invites · ${data.totals.dormant} inactive 30+ days`} />
          </div>

          <Chart series={data.series} />

          {data.lockedUsers.length > 0 && (
            <Card className="border-danger/30 p-4">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-danger">
                <KeyRound className="size-4" /> Locked accounts
              </div>
              {data.lockedUsers.map((u) => (
                <div key={u.email} className="text-sm">
                  {u.name} ({u.email}) · locked until {formatDateTime(u.until)}
                </div>
              ))}
            </Card>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Most failed sign-ins</h3>
              {data.failedByUser.length === 0 ? (
                <Card><Empty text="No failed sign-ins. 🎉" /></Card>
              ) : (
                <Table head={["Account", "Failures", "IPs", "Last"]}>
                  {data.failedByUser.map((f, i) => (
                    <tr key={i}>
                      <Td>{who(f.user)}</Td>
                      <Td><Badge tone={f.count >= 5 ? "red" : f.count >= 3 ? "amber" : "gray"}>{f.count}</Badge></Td>
                      <Td className="font-mono text-[11px] text-muted">{f.ips.join(", ") || "—"}</Td>
                      <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(f.last)}</Td>
                    </tr>
                  ))}
                </Table>
              )}
            </div>
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Recent sign-ins</h3>
              {data.recentLogins.length === 0 ? (
                <Card><Empty text="No sign-ins in this period." /></Card>
              ) : (
                <Table head={["Person", "Method", "IP", "When"]}>
                  {data.recentLogins.map((l, i) => (
                    <tr key={i}>
                      <Td>{l.user?.name ?? "Unknown"}</Td>
                      <Td className="text-xs text-muted">{l.method}</Td>
                      <Td className="font-mono text-[11px] text-muted">{l.ip ?? "—"}</Td>
                      <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(l.at)}</Td>
                    </tr>
                  ))}
                </Table>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold"><Users className="size-4" /> Data exports, imports and invoices</h3>
            {data.exports.length === 0 ? (
              <Card><Empty text="No exports or imports in this period." /></Card>
            ) : (
              <Table head={["Who", "What", "Details", "When"]}>
                {data.exports.map((e, i) => (
                  <tr key={i}>
                    <Td>{e.user?.name ?? "System"}</Td>
                    <Td><Badge tone={e.action === "data.exported" ? "blue" : e.action === "data.imported" ? "amber" : "gray"}>{e.action.replace("data.", "").replace("invoice.", "invoice ")}</Badge></Td>
                    <Td className="text-xs text-muted">{[e.kind && labelize(String(e.kind)), e.rows !== undefined && `${e.rows} rows`, e.format].filter(Boolean).join(" · ") || "—"}</Td>
                    <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(e.at)}</Td>
                  </tr>
                ))}
              </Table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
