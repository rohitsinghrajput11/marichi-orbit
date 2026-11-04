"use client";

import { CalendarClock, CircleAlert, Clock3, FolderKanban, ListTodo, OctagonPause, ReceiptText, Timer } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge, Card, Empty, ErrorText, PageHeader, Spinner, Stat, cn, formatDate, formatMoney, labelize } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/use-api";
import type { Progress, Ref } from "@/lib/types";
import { refName } from "@/lib/types";

type ProjectRow = { _id: string; code: string; name: string; status?: string; health?: string; progress: Progress };

type ItemRow = { _id: string; key: string; title: string; status?: string; dueDate?: string; project?: string; projectCode?: string; overdue?: boolean; blockedReason?: string; assigneeId?: Ref | null };

type Dashboard = {
  myWork: { open: number; overdue: number; dueThisWeek: number };
  member?: { dueSoon: ItemRow[]; timeThisWeek: { total: number; billable: number; byStatus: Record<string, number> } };
  pendingTimesheetApprovals?: number;
  pendingTimesheetUnlocks?: number;
  billingMilestonesReady?: number;
  invoiceReadyHours?: number;
  managedProjects?: ProjectRow[];
  overdueItems?: ItemRow[];
  blockedItems?: ItemRow[];
  projects?: ProjectRow[];
  awaitingAcceptance?: ItemRow[];
  portfolio?: { total: number; byStatus: Record<string, number>; byHealth: Record<string, number>; byType: Record<string, number> };
  atRiskProjects?: { _id: string; code: string; name: string; health: string; reason?: string; dueDate?: string }[];
  financialTotals?: { currency: string; revenue: number; cost: number; margin: number; marginPercent: number | null }[];
  budgetAlerts?: { _id: string; code: string; highestThreshold: number }[];
  budgetBurn?: { _id: string; code: string; name: string; currency: string; hoursBurnPercent: number | null; moneyBurnPercent?: number | null; forecastExhaustionDate?: string | null }[];
};

const healthTone: Record<string, string> = { on_track: "green", at_risk: "amber", off_track: "red" };

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function ProgressBar({ percent }: { percent: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
      <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
    </div>
  );
}

function ProjectList({ title, projects }: { title: string; projects: ProjectRow[] }) {
  return (
    <Card>
      <div className="border-b px-4 py-3 font-medium">{title}</div>
      {projects.length === 0 ? (
        <Empty text="No projects" />
      ) : (
        <div className="divide-y">
          {projects.map((p) => (
            <Link key={p._id} href={`/projects/${p._id}`} className="block px-4 py-3 hover:bg-surface-2/60">
              <div className="mb-2 flex items-center gap-2">
                <span className="font-mono text-xs text-muted">{p.code}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                {p.health && <Badge tone={healthTone[p.health]}>{p.health}</Badge>}
                {!p.health && p.status && <Badge>{p.status}</Badge>}
              </div>
              <div className="flex items-center gap-3">
                <ProgressBar percent={p.progress.percent} />
                <span className="w-10 text-right text-xs tabular-nums text-muted">{p.progress.percent}%</span>
              </div>
              <div className="mt-1 flex gap-3 text-xs text-muted">
                <span>
                  {p.progress.done}/{p.progress.total} done
                </span>
                {p.progress.overdue > 0 && <span className="text-danger">{p.progress.overdue} overdue</span>}
                {p.progress.blocked > 0 && <span className="text-warning">{p.progress.blocked} blocked</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}

function BarList({ title, counts, tones }: { title: string; counts: Record<string, number>; tones?: Record<string, string> }) {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map((e) => e[1]));
  const color: Record<string, string> = { green: "bg-success", amber: "bg-warning", red: "bg-danger" };
  return (
    <div>
      <div className="mb-2 text-xs font-medium text-muted">{title}</div>
      {entries.length === 0 && <div className="text-xs text-muted">—</div>}
      <div className="space-y-1.5">
        {entries.map(([key, value]) => (
          <div key={key} className="flex items-center gap-2 text-xs">
            <span className="w-20 shrink-0 truncate">{labelize(key)}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
              <div className={cn("h-full rounded-full", color[tones?.[key] ?? ""] ?? "bg-foreground/75")} style={{ width: `${(value / max) * 100}%` }} />
            </div>
            <span className="w-6 text-right tabular-nums">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
        {description && <p className="mt-0.5 text-[12.5px] text-muted">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function ItemList({ title, items, empty, detail, action }: { title: string; items: ItemRow[]; empty: string; detail?: (item: ItemRow) => ReactNode; action?: ReactNode }) {
  return (
    <Card>
      <div className="flex items-center justify-between border-b px-4 py-3">
        <span className="font-medium">{title}</span>
        {action}
      </div>
      {items.length === 0 ? (
        <Empty text={empty} />
      ) : (
        <div className="divide-y">
          {items.map((w) => (
            <Link key={w._id} href={`/work-items/${w._id}`} className={cn("flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60", w.overdue && "bg-danger/5")}>
              <span className="w-24 shrink-0 font-mono text-xs text-muted">{w.key}</span>
              <span className="min-w-0 flex-1 truncate">{w.title}</span>
              {detail?.(w)}
              {w.status && <Badge>{w.status}</Badge>}
              {"dueDate" in w && <span className={cn("w-24 text-right text-xs", w.overdue ? "font-medium text-danger" : "text-muted")}>{w.dueDate ? formatDate(w.dueDate) : "No due date"}</span>}
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}

function BurnBar({ percent }: { percent?: number | null }) {
  if (percent === null || percent === undefined) return <span className="text-xs text-muted">—</span>;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-2">
        <div className={cn("h-full rounded-full", percent >= 100 ? "bg-danger" : percent >= 80 ? "bg-warning" : "bg-accent")} style={{ width: `${Math.min(100, percent)}%` }} />
      </div>
      <span className="w-10 text-xs tabular-nums text-muted">{percent}%</span>
    </div>
  );
}

function BudgetAlerts({ alerts }: { alerts: NonNullable<Dashboard["budgetAlerts"]> }) {
  return (
    <Card>
      <div className="border-b px-4 py-3 font-medium">Budget alerts</div>
      {alerts.length === 0 ? (
        <Empty text="No budget alerts" />
      ) : (
        <div className="divide-y">
          {alerts.map((a) => (
            <Link key={a._id} href={`/projects/${a._id}`} className="flex items-center justify-between px-4 py-2.5 hover:bg-surface-2/60">
              <span className="font-mono text-xs">{a.code}</span>
              <Badge tone={a.highestThreshold >= 100 ? "red" : "amber"}>{`${a.highestThreshold}% of budget`}</Badge>
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}

const muted = (text?: string) => <span className="hidden text-xs text-muted sm:inline">{text}</span>;

export default function DashboardPage() {
  const { me, hasRole } = useAuth();
  const { data, error, loading } = useApi<Dashboard>("/reports/dashboard");

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorText error={error ?? "Could not load dashboard"} />;

  const client = !!me?.user.isExternal;
  const noProjects = data.portfolio ? data.portfolio.total === 0 : !data.managedProjects?.length && !data.projects?.length && data.myWork.open === 0;
  const time = data.member?.timeThisWeek;
  const sections: { key: string; primary: boolean; node: ReactNode }[] = [];

  if (client) {
    sections.push({
      key: "client",
      primary: true,
      node: (
        <Section title="Your projects" description="Progress on the work being delivered for you.">
          <div className="grid gap-6 lg:grid-cols-2">
            <ProjectList title="Projects" projects={data.projects ?? []} />
            <ItemList title="Deliverables awaiting your acceptance" items={data.awaitingAcceptance ?? []} empty="Nothing is waiting for your review." detail={(d) => muted(d.projectCode)} />
          </div>
        </Section>
      ),
    });
  }

  if (data.portfolio) {
    const atRisk = data.atRiskProjects ?? [];
    sections.push({
      key: "executive",
      primary: hasRole("EX", "SA", "OA"),
      node: (
        <Section title="Executive overview" description="Portfolio health across every project you can see.">
          {data.financialTotals && data.financialTotals.length > 0 && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {data.financialTotals.map((t) => (
                <Stat key={t.currency} icon={ReceiptText} label={`Revenue (${t.currency})`} value={formatMoney(t.revenue, t.currency)} sub={`Margin ${formatMoney(t.margin, t.currency)}${t.marginPercent !== null ? ` · ${t.marginPercent}%` : ""}`} />
              ))}
            </div>
          )}
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="p-4">
              <div className="mb-4 flex items-baseline justify-between">
                <span className="font-medium">Portfolio</span>
                <span className="text-xs text-muted">{data.portfolio.total} projects</span>
              </div>
              <div className="space-y-5">
                <BarList title="By status" counts={data.portfolio.byStatus} />
                <BarList title="By health" counts={data.portfolio.byHealth} tones={healthTone} />
                <BarList title="By type" counts={data.portfolio.byType} />
              </div>
            </Card>
            <Card className="lg:col-span-2">
              <div className="flex items-center justify-between border-b px-4 py-3">
                <span className="font-medium">At-risk projects</span>
                <Link href="/reports" className="text-xs text-accent hover:underline">
                  Portfolio report
                </Link>
              </div>
              {atRisk.length === 0 ? (
                <Empty text="Every project is on track." />
              ) : (
                <div className="divide-y">
                  {atRisk.map((p) => (
                    <Link key={p._id} href={`/projects/${p._id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60">
                      <span className="w-20 shrink-0 font-mono text-xs text-muted">{p.code}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{p.name}</span>
                        {p.reason && <span className="block truncate text-xs text-muted">{p.reason}</span>}
                      </span>
                      <Badge tone={healthTone[p.health]}>{p.health}</Badge>
                      <span className="w-24 text-right text-xs text-muted">{formatDate(p.dueDate)}</span>
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </Section>
      ),
    });
  }

  if (!client && (data.managedProjects || data.pendingTimesheetApprovals !== undefined || hasRole("PM", "PG", "AM", "PD"))) {
    sections.push({
      key: "pm",
      primary: hasRole("PM", "PG", "AM", "PD"),
      node: (
        <Section title="Project management" description="Projects you own or manage and what needs your attention.">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Projects I manage" icon={FolderKanban} value={data.managedProjects?.length ?? 0} />
            <Stat label="Overdue items" icon={CircleAlert} value={<span className={data.overdueItems?.length ? "text-danger" : ""}>{data.overdueItems?.length ?? 0}</span>} />
            <Stat label="Blocked items" icon={OctagonPause} value={<span className={data.blockedItems?.length ? "text-warning" : ""}>{data.blockedItems?.length ?? 0}</span>} />
            <Stat label="Timesheets to approve" icon={Clock3} value={data.pendingTimesheetApprovals ?? 0} />
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              {data.managedProjects && <ProjectList title="Projects I manage" projects={data.managedProjects} />}
              {data.overdueItems && <ItemList title="Overdue" items={data.overdueItems.map((w) => ({ ...w, overdue: true }))} empty="Nothing overdue." detail={(w) => muted(refName(w.assigneeId))} />}
              {data.blockedItems && <ItemList title="Blocked" items={data.blockedItems} empty="Nothing blocked." detail={(w) => <span className="max-w-48 truncate text-xs text-warning">{w.blockedReason || "Blocked"}</span>} />}
            </div>
            <div className="space-y-6">
              {data.budgetAlerts && <BudgetAlerts alerts={data.budgetAlerts} />}
              {data.pendingTimesheetApprovals !== undefined && (
                <Card className="p-4">
                  <div className="font-medium">Time approvals</div>
                  <p className="mt-1 text-xs text-muted">{data.pendingTimesheetApprovals} timesheet{data.pendingTimesheetApprovals === 1 ? "" : "s"} waiting for you.</p>
                  <Link href="/timesheets" className="mt-2 inline-block text-xs text-accent hover:underline">
                    Review timesheets
                  </Link>
                </Card>
              )}
            </div>
          </div>
        </Section>
      ),
    });
  }

  if (data.budgetBurn) {
    sections.push({
      key: "finance",
      primary: hasRole("FN"),
      node: (
        <Section title="Finance" description="Budget burn, billing readiness and timesheet corrections.">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Invoice-ready hours" icon={ReceiptText} value={data.invoiceReadyHours ?? 0} sub="Approved billable, this month" />
            <Stat label="Milestones ready to bill" value={data.billingMilestonesReady ?? 0} />
            {data.pendingTimesheetUnlocks !== undefined && <Stat label="Unlocked timesheets" value={data.pendingTimesheetUnlocks} sub="Awaiting resubmission" />}
            <Stat label="Service projects" value={data.budgetBurn.length} />
          </div>
          <Card>
            <div className="border-b px-4 py-3 font-medium">Budget burn by service project</div>
            {data.budgetBurn.length === 0 ? (
              <Empty text="No service projects" />
            ) : (
              <div className="divide-y">
                {data.budgetBurn.map((p) => (
                  <Link key={p._id} href={`/projects/${p._id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 hover:bg-surface-2/60">
                    <span className="w-20 shrink-0 font-mono text-xs text-muted">{p.code}</span>
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    <span className="flex items-center gap-2 text-xs text-muted">
                      Hours <BurnBar percent={p.hoursBurnPercent} />
                    </span>
                    <span className="flex items-center gap-2 text-xs text-muted">
                      Budget <BurnBar percent={p.moneyBurnPercent} />
                    </span>
                    {p.forecastExhaustionDate && <span className="text-xs text-muted">Exhausts {formatDate(p.forecastExhaustionDate)}</span>}
                  </Link>
                ))}
              </div>
            )}
          </Card>
          {!sections.some((x) => x.key === "pm") && data.budgetAlerts && <BudgetAlerts alerts={data.budgetAlerts} />}
        </Section>
      ),
    });
  }

  if (data.member) {
    sections.push({
      key: "member",
      primary: !sections.some((x) => x.primary),
      node: (
        <Section title="My work" description="Your assignments and time this week.">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Open work items" icon={ListTodo} value={data.myWork.open} />
            <Stat label="Overdue" icon={CircleAlert} value={<span className={data.myWork.overdue ? "text-danger" : ""}>{data.myWork.overdue}</span>} />
            <Stat label="Due this week" icon={CalendarClock} value={data.myWork.dueThisWeek} />
            <Stat
              label="My time this week"
              icon={Timer}
              value={`${time?.total ?? 0}h`}
              sub={time ? [`${time.billable}h billable`, ...Object.entries(time.byStatus).map(([k, v]) => `${v}h ${labelize(k).toLowerCase()}`)].join(" · ") : undefined}
            />
          </div>
          <ItemList
            title="Due soon"
            items={data.member.dueSoon}
            empty="Nothing due in the next 7 days. Enjoy the calm."
            detail={(w) => muted(w.project)}
            action={
              <Link href="/my-work" className="text-xs text-accent hover:underline">
                View all
              </Link>
            }
          />
        </Section>
      ),
    });
  }

  const ordered = [...sections.filter((x) => x.primary), ...sections.filter((x) => !x.primary)];

  return (
    <div className="space-y-8">
      <PageHeader title={`${greeting()}, ${me?.user.name.split(" ")[0] ?? ""}`} description="Here is what is happening across your work today." />

      {noProjects && !client && (
        <Card className="p-6">
          <h2 className="text-lg font-semibold">Get started with Marichi Orbit</h2>
          <p className="mt-1 text-muted">Set up your organization in a few steps.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { href: "/workspaces", step: "1", title: "Create a workspace", text: "Group projects by business unit or product line." },
              { href: "/clients", step: "2", title: "Add clients", text: "Track who you deliver service projects for." },
              { href: "/projects", step: "3", title: "Start a project", text: "Plan milestones and work items." },
              { href: "/people", step: "4", title: "Invite people", text: "Bring your team and clients on board." },
            ].map((s) => (
              <Link key={s.href} href={s.href} className="rounded-lg border p-4 hover:border-accent/50 hover:bg-surface-2/60">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent">{s.step}</span>
                <div className="mt-2 font-medium">{s.title}</div>
                <div className="mt-0.5 text-xs text-muted">{s.text}</div>
              </Link>
            ))}
          </div>
        </Card>
      )}

      {ordered.map((x) => (
        <div key={x.key}>{x.node}</div>
      ))}
    </div>
  );
}
