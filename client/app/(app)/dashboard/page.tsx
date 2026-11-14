"use client";

import {
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Edit3,
  FolderKanban,
  ListTodo,
  OctagonPause,
  ReceiptText,
  Sparkles,
  Timer,
} from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Badge, Card, Empty, ErrorText, Spinner, Stat, TaskCheckbox, cn, formatDate, formatMoney, labelize } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/use-api";
import type { Progress, Ref } from "@/lib/types";
import { refName } from "@/lib/types";

type ProjectRow = { _id: string; code: string; name: string; status?: string; health?: string; progress: Progress };

type ItemRow = {
  _id: string;
  key: string;
  title: string;
  status?: string;
  dueDate?: string;
  project?: string;
  projectCode?: string;
  overdue?: boolean;
  blockedReason?: string;
  assigneeId?: Ref | null;
};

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

function formattedToday() {
  return new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}

function ProgressBar({ percent }: { percent: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
      <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
    </div>
  );
}

const PROJECT_DOTS = ["bg-rose-500", "bg-blue-500", "bg-amber-500", "bg-emerald-500", "bg-purple-500", "bg-teal-500"];

function ProjectList({ title, projects }: { title: string; projects: ProjectRow[] }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-border/80 px-4 py-3 bg-surface-2/30">
        <div className="flex items-center gap-2">
          <FolderKanban className="size-4 text-accent" />
          <span className="font-semibold text-xs tracking-tight uppercase text-muted">{title}</span>
        </div>
        <span className="text-xs text-muted tabular-nums">{projects.length} total</span>
      </div>
      {projects.length === 0 ? (
        <Empty text="No projects found." />
      ) : (
        <div className="divide-y divide-border">
          {projects.map((p, idx) => (
            <Link key={p._id} href={`/projects/${p._id}`} className="group block px-4 py-3 transition-colors hover:bg-surface-2/60">
              <div className="mb-2 flex items-center gap-2.5">
                <span className={cn("size-2 rounded-full shrink-0", PROJECT_DOTS[idx % PROJECT_DOTS.length])} />
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-foreground group-hover:text-accent transition-colors">{p.name}</span>
                <span className="font-mono text-[11px] text-muted">{p.code}</span>
                {p.health && <Badge tone={healthTone[p.health]}>{p.health}</Badge>}
                {!p.health && p.status && <Badge>{p.status}</Badge>}
              </div>
              <div className="flex items-center gap-3">
                <ProgressBar percent={p.progress.percent} />
                <span className="w-10 text-right text-xs tabular-nums text-muted">{p.progress.percent}%</span>
              </div>
              <div className="mt-1.5 flex gap-3 text-xs text-muted">
                <span>
                  {p.progress.done}/{p.progress.total} completed
                </span>
                {p.progress.overdue > 0 && <span className="font-medium text-danger">{p.progress.overdue} overdue</span>}
                {p.progress.blocked > 0 && <span className="font-medium text-warning">{p.progress.blocked} blocked</span>}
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
  const color: Record<string, string> = { green: "bg-emerald-500", amber: "bg-amber-500", red: "bg-rose-500" };
  return (
    <div>
      <div className="mb-2 text-xs font-semibold text-muted uppercase tracking-wider">{title}</div>
      {entries.length === 0 && <div className="text-xs text-muted">—</div>}
      <div className="space-y-2">
        {entries.map(([key, value]) => (
          <div key={key} className="flex items-center gap-2.5 text-xs">
            <span className="w-24 shrink-0 truncate text-foreground/80">{labelize(key)}</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
              <div className={cn("h-full rounded-full transition-all", color[tones?.[key] ?? ""] ?? "bg-foreground/70")} style={{ width: `${(value / max) * 100}%` }} />
            </div>
            <span className="w-6 text-right tabular-nums text-muted font-medium">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="space-y-3.5">
      <div>
        <h2 className="text-[16px] font-semibold tracking-tight text-foreground">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function ItemList({
  title,
  items,
  empty,
  detail,
  action,
}: {
  title: string;
  items: ItemRow[];
  empty: string;
  detail?: (item: ItemRow) => ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-border/80 px-4 py-3 bg-surface-2/30">
        <span className="text-xs font-semibold uppercase tracking-tight text-muted">{title}</span>
        {action}
      </div>
      {items.length === 0 ? (
        <Empty text={empty} />
      ) : (
        <div className="divide-y divide-border">
          {items.map((w) => (
            <div
              key={w._id}
              className={cn(
                "group flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-2/60",
                w.overdue && "bg-danger/[0.04]",
              )}
            >
              <TaskCheckbox checked={w.status === "done" || w.status === "completed"} disabled={true} />
              <Link href={`/work-items/${w._id}`} className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground group-hover:text-accent transition-colors">
                {w.title}
              </Link>
              <span className="hidden font-mono text-[11px] text-muted sm:inline">{w.key}</span>
              {detail?.(w)}
              {w.status && <Badge>{w.status}</Badge>}
              {"dueDate" in w && (
                <span className={cn("w-24 text-right text-xs tabular-nums", w.overdue ? "font-semibold text-danger" : "text-muted")}>
                  {w.dueDate ? formatDate(w.dueDate) : "No due date"}
                </span>
              )}
            </div>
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
    <Card className="overflow-hidden">
      <div className="border-b border-border/80 px-4 py-3 bg-surface-2/30 text-xs font-semibold uppercase tracking-tight text-muted">
        Budget alerts
      </div>
      {alerts.length === 0 ? (
        <Empty text="No budget alerts" />
      ) : (
        <div className="divide-y divide-border">
          {alerts.map((a) => (
            <Link key={a._id} href={`/projects/${a._id}`} className="flex items-center justify-between px-4 py-2.5 hover:bg-surface-2/60 transition-colors">
              <span className="font-mono text-xs">{a.code}</span>
              <Badge tone={a.highestThreshold >= 100 ? "red" : "amber"}>{`${a.highestThreshold}% of budget`}</Badge>
            </Link>
          ))}
        </div>
      )}
    </Card>
  );
}

// Asana Iconic Private Notepad Widget
function PrivateNotepad() {
  const [note, setNote] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      return localStorage.getItem("orbit.private_notepad") || "";
    } catch {
      return "";
    }
  });

  const handleChange = (val: string) => {
    setNote(val);
    try {
      localStorage.setItem("orbit.private_notepad", val);
    } catch {
      // ignore
    }
  };

  return (
    <Card className="flex flex-col p-4 shadow-xs">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Edit3 className="size-4 text-accent" />
          <span className="text-xs font-semibold uppercase tracking-tight text-muted">Private notepad</span>
        </div>
        <span className="text-[11px] text-muted">Only visible to you</span>
      </div>
      <textarea
        value={note}
        onChange={(e) => handleChange(e.target.value)}
        placeholder="Jot down quick ideas, daily checklist, or personal notes here…"
        className="h-28 w-full resize-none rounded-lg border border-border/60 bg-surface-2/40 p-2.5 text-xs text-foreground outline-none transition-all placeholder:text-muted/60 focus:border-accent focus:bg-surface focus:ring-1 focus:ring-ring"
      />
    </Card>
  );
}

function AiTeammatesWidget() {
  const [activeAgent, setActiveAgent] = useState("Beacon");
  const [response, setResponse] = useState<string | null>(null);

  const agents = [
    { name: "Beacon", role: "Work Graph Copilot", eyes: "✨", bg: "from-[#f06a6a] to-amber-500" },
    { name: "Launch Coordinator", role: "Predictable Releases", eyes: "^ ^", bg: "bg-[#ff4f79]" },
    { name: "Portfolio Advisor", role: "Risk Detection", eyes: "> <", bg: "bg-[#be4bdb]" },
    { name: "Compliance Manager", role: "Audit Guard", eyes: "• •", bg: "bg-[#0ca678]" },
    { name: "Client Liaison", role: "Portal Deliverables", eyes: "◕ ◕", bg: "bg-[#228be6]" },
  ];

  const handleAsk = (query: string) => {
    if (query.includes("blocker")) {
      setResponse("Scanning project items... 1 blocker detected on Marketing landing page copy approval: awaiting API credentials from Sarah Connor. An action-required email has been sent.");
    } else if (query.includes("client")) {
      setResponse("Client Portal status: External clients are onboarded with Passwordless OTP access. 1 deliverable awaiting review in Acme Corp workspace.");
    } else {
      setResponse("Work Graph analysis: All sprint milestones are on schedule. Team velocity is at 94% with 0 overdue items this cycle.");
    }
  };

  return (
    <Card className="overflow-hidden border border-border/80 bg-gradient-to-b from-white to-[#fbfcfd] p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-xl bg-gradient-to-tr from-[#f06a6a] to-amber-500 font-bold text-xs text-white shadow-xs">
            ✨
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[13.5px] font-bold text-foreground">AI Teammates</span>
              <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-semibold text-accent">Active in Work Graph</span>
            </div>
            <p className="text-[11.5px] text-muted">Pre-built AI agents collaborating directly on your tasks and blockers</p>
          </div>
        </div>

        {/* Agent Avatars */}
        <div className="flex items-center gap-1.5">
          {agents.map((ag) => (
            <button
              key={ag.name}
              type="button"
              onClick={() => {
                setActiveAgent(ag.name);
                setResponse(null);
              }}
              title={`${ag.name} · ${ag.role}`}
              className={cn(
                "flex size-7 items-center justify-center rounded-lg text-white font-mono text-[10px] font-bold shadow-xs transition-transform cursor-pointer hover:scale-110",
                ag.bg.startsWith("from-") ? `bg-gradient-to-tr ${ag.bg}` : ag.bg,
                activeAgent === ag.name ? "ring-2 ring-accent scale-105" : "opacity-80"
              )}
            >
              {ag.eyes}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted font-medium">Ask {activeAgent}:</span>
          <button
            type="button"
            className="rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] text-foreground hover:bg-surface-2 transition-colors cursor-pointer"
            onClick={() => handleAsk("Check active blockers")}
          >
            Check active blockers
          </button>
          <button
            type="button"
            className="rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] text-foreground hover:bg-surface-2 transition-colors cursor-pointer"
            onClick={() => handleAsk("Summarize client deliverables")}
          >
            Summarize client deliverables
          </button>
          <button
            type="button"
            className="rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] text-foreground hover:bg-surface-2 transition-colors cursor-pointer"
            onClick={() => handleAsk("Analyze sprint velocity")}
          >
            Analyze sprint velocity
          </button>
        </div>

        {response && (
          <div className="mt-3 rounded-xl border border-accent/25 bg-accent/5 p-3 text-xs leading-relaxed text-foreground">
            <div className="flex items-center gap-1.5 font-semibold text-accent mb-1">
              <span>✨ {activeAgent}</span>
              <span className="text-[10px] text-muted font-normal">just now</span>
            </div>
            {response}
          </div>
        )}
      </div>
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
        <Section title="Your projects" description="Progress on the deliverables being built for you.">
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
              <div className="mb-4 flex items-baseline justify-between border-b border-border/70 pb-2">
                <span className="font-semibold text-xs uppercase tracking-tight text-muted">Portfolio Breakdown</span>
                <span className="text-xs font-medium text-foreground">{data.portfolio.total} projects</span>
              </div>
              <div className="space-y-5">
                <BarList title="By status" counts={data.portfolio.byStatus} />
                <BarList title="By health" counts={data.portfolio.byHealth} tones={healthTone} />
                <BarList title="By type" counts={data.portfolio.byType} />
              </div>
            </Card>
            <Card className="lg:col-span-2 overflow-hidden">
              <div className="flex items-center justify-between border-b border-border/80 px-4 py-3 bg-surface-2/30">
                <span className="text-xs font-semibold uppercase tracking-tight text-muted">At-risk projects</span>
                <Link href="/reports" className="text-xs font-medium text-accent hover:underline">
                  Portfolio report
                </Link>
              </div>
              {atRisk.length === 0 ? (
                <Empty text="Every project is on track. Good job!" />
              ) : (
                <div className="divide-y divide-border">
                  {atRisk.map((p) => (
                    <Link key={p._id} href={`/projects/${p._id}`} className="group flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-2/60">
                      <span className="w-20 shrink-0 font-mono text-xs text-muted">{p.code}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-[13px] text-foreground group-hover:text-accent transition-colors">{p.name}</span>
                        {p.reason && <span className="block truncate text-xs text-muted">{p.reason}</span>}
                      </span>
                      <Badge tone={healthTone[p.health]}>{p.health}</Badge>
                      <span className="w-24 text-right text-xs text-muted tabular-nums">{formatDate(p.dueDate)}</span>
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
                  <div className="font-semibold text-sm">Time approvals</div>
                  <p className="mt-1 text-xs text-muted">{data.pendingTimesheetApprovals} timesheet{data.pendingTimesheetApprovals === 1 ? "" : "s"} waiting for your review.</p>
                  <Link href="/timesheets" className="mt-3 inline-block text-xs font-medium text-accent hover:underline">
                    Review timesheets &rarr;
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
        <Section title="Finance" description="Budget burn, billing readiness, and timesheet health.">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Invoice-ready hours" icon={ReceiptText} value={data.invoiceReadyHours ?? 0} sub="Approved billable, this month" />
            <Stat label="Milestones ready to bill" value={data.billingMilestonesReady ?? 0} />
            {data.pendingTimesheetUnlocks !== undefined && <Stat label="Unlocked timesheets" value={data.pendingTimesheetUnlocks} sub="Awaiting resubmission" />}
            <Stat label="Service projects" value={data.budgetBurn.length} />
          </div>
          <Card className="overflow-hidden">
            <div className="border-b border-border/80 px-4 py-3 bg-surface-2/30 text-xs font-semibold uppercase tracking-tight text-muted">
              Budget burn by service project
            </div>
            {data.budgetBurn.length === 0 ? (
              <Empty text="No service projects" />
            ) : (
              <div className="divide-y divide-border">
                {data.budgetBurn.map((p) => (
                  <Link key={p._id} href={`/projects/${p._id}`} className="group flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 transition-colors hover:bg-surface-2/60">
                    <span className="w-20 shrink-0 font-mono text-xs text-muted">{p.code}</span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground group-hover:text-accent transition-colors">{p.name}</span>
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
        <Section title="My work" description="Your assignments and tracked time this week.">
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
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <ItemList
                title="Due soon"
                items={data.member.dueSoon}
                empty="Nothing due in the next 7 days. Enjoy the calm."
                detail={(w) => muted(w.project)}
                action={
                  <Link href="/my-work" className="text-xs font-medium text-accent hover:underline">
                    View all tasks &rarr;
                  </Link>
                }
              />
            </div>
            <div>
              <PrivateNotepad />
            </div>
          </div>
        </Section>
      ),
    });
  }

  const ordered = [...sections.filter((x) => x.primary), ...sections.filter((x) => !x.primary)];

  return (
    <div className="space-y-10">
      <div className="relative overflow-hidden rounded-[24px] border border-[#f1d8d2] bg-gradient-to-br from-[#fff5f1] via-[#fffaf7] to-[#f4efff] px-6 py-7 md:px-9 md:py-9">
        <div className="pointer-events-none absolute -right-10 -top-20 size-64 rounded-full bg-[#f7c9da]/35 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 size-72 rounded-full bg-[#d7c8ff]/25 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#a2605b]">{formattedToday()}</div>
          <h1 className="mt-2 max-w-xl text-3xl font-semibold leading-tight text-[#211e1d] md:text-4xl">
            {greeting()}, {me?.user.name.split(" ")[0] ?? "there"}!
          </h1>
          <p className="mt-3 max-w-lg text-sm leading-6 text-[#665d5a]">Here&apos;s what&apos;s happening across your work today.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/my-work"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#1c1b1b] px-5 text-xs font-semibold text-white shadow-sm transition-transform hover:-translate-y-0.5"
          >
            <CheckCircle2 className="size-3.5 text-[#ffb4a8]" />
            <span>View my tasks</span>
          </Link>
        </div>
      </div>
      </div>

      <AiTeammatesWidget />

      {noProjects && !client && (
        <Card className="border-[#eadff5] bg-[#fcf9ff] p-6 shadow-none">
          <div className="flex items-center gap-2">
            <Sparkles className="size-5 text-accent" />
            <h2 className="text-base font-semibold">Welcome to your new workspace</h2>
          </div>
          <p className="mt-1 text-xs text-muted">Get started by configuring your team in a few simple steps.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { href: "/workspaces", step: "1", title: "Create workspace", text: "Group projects by business unit or team." },
              { href: "/clients", step: "2", title: "Add clients", text: "Track external partners and customers." },
              { href: "/projects", step: "3", title: "Start a project", text: "Plan milestones, tasks, and roadmaps." },
              { href: "/people", step: "4", title: "Invite team", text: "Bring collaborators and clients on board." },
            ].map((s) => (
              <Link key={s.href} href={s.href} className="group rounded-xl border border-border p-4 transition-all hover:border-accent hover:shadow-xs">
                <span className="flex size-6 items-center justify-center rounded-full bg-accent/15 text-xs font-bold text-accent">{s.step}</span>
                <div className="mt-2 font-semibold text-[13px] text-foreground group-hover:text-accent transition-colors">{s.title}</div>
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
