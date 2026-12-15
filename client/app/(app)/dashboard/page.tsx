"use client";

import { ClientHome } from "@/components/client-home";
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
  Users,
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
  orgStats?: { totalTasks: number; overdueTasks: number; unassignedTasks: number; ongoingProjects: number; totalProjects: number };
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
        <h2 className="text-[20px] font-bold tracking-[-0.03em] text-foreground">{title}</h2>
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
function PrivateNotepad({ userId }: { userId: string }) {
  const storageKey = `orbit.private_notepad.${userId}`;
  const [note, setNote] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      return localStorage.getItem(storageKey) || "";
    } catch {
      return "";
    }
  });

  const handleChange = (val: string) => {
    setNote(val);
    try {
      localStorage.setItem(storageKey, val);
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

function BeaconMini() {
  return (
    <svg viewBox="0 0 100 80" className="size-10 drop-shadow-xs" fill="none">
      <defs>
        <radialGradient id="dashBeaconGrad" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#ffb088" />
          <stop offset="60%" stopColor="#f06a6a" />
          <stop offset="100%" stopColor="#c0264d" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="40" r="26" fill="url(#dashBeaconGrad)" />
      <ellipse cx="44" cy="24" rx="10" ry="4" fill="#ffffff" opacity="0.4" transform="rotate(-15 44 24)" />
      <path d="M 50 25 L 53 35 L 63 38 L 53 41 L 50 51 L 47 41 L 37 38 L 47 35 Z" fill="#ffffff" />
    </svg>
  );
}

function LaunchMini() {
  return (
    <svg viewBox="0 0 100 80" className="size-10 drop-shadow-xs" fill="none">
      <defs>
        <radialGradient id="dashPinkGrad" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#ff7b9a" />
          <stop offset="60%" stopColor="#ff3366" />
          <stop offset="100%" stopColor="#d81b60" />
        </radialGradient>
      </defs>
      <ellipse cx="28" cy="45" rx="18" ry="22" fill="url(#dashPinkGrad)" />
      <ellipse cx="50" cy="38" rx="20" ry="24" fill="url(#dashPinkGrad)" />
      <ellipse cx="72" cy="45" rx="18" ry="22" fill="url(#dashPinkGrad)" />
      <ellipse cx="44" cy="24" rx="7" ry="3.5" fill="#ffffff" opacity="0.35" transform="rotate(-15 44 24)" />
      <path d="M 38 40 Q 40 35 44 35 Q 40 35 38 30 Q 36 35 32 35 Q 36 35 38 40 Z" fill="#151617" />
      <path d="M 60 40 Q 62 35 66 35 Q 62 35 60 30 Q 58 35 54 35 Q 58 35 60 40 Z" fill="#151617" />
    </svg>
  );
}

function PortfolioMini() {
  return (
    <svg viewBox="0 0 100 80" className="size-10 drop-shadow-xs" fill="none">
      <defs>
        <radialGradient id="dashPurpleGrad" cx="30%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#e879f9" />
          <stop offset="60%" stopColor="#c026d3" />
          <stop offset="100%" stopColor="#7e22ce" />
        </radialGradient>
      </defs>
      <rect x="22" y="28" width="24" height="34" rx="12" fill="url(#dashPurpleGrad)" />
      <rect x="42" y="38" width="34" height="24" rx="12" fill="url(#dashPurpleGrad)" />
      <circle cx="34" cy="28" r="14" fill="url(#dashPurpleGrad)" />
      <path d="M 28 32 L 35 36 L 28 40" stroke="#151617" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M 44 32 L 37 36 L 44 40" stroke="#151617" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ComplianceMini() {
  return (
    <svg viewBox="0 0 100 80" className="size-10 drop-shadow-xs" fill="none">
      <defs>
        <radialGradient id="dashTealGrad" cx="35%" cy="25%" r="75%">
          <stop offset="0%" stopColor="#2dd4bf" />
          <stop offset="60%" stopColor="#0d9488" />
          <stop offset="100%" stopColor="#064e3b" />
        </radialGradient>
      </defs>
      <ellipse cx="50" cy="42" rx="26" ry="24" fill="url(#dashTealGrad)" />
      <ellipse cx="45" cy="22" rx="11" ry="3.5" fill="#ffffff" opacity="0.35" />
      <rect x="41" y="36" width="4" height="11" rx="2" fill="#042f2e" />
      <rect x="55" y="36" width="4" height="11" rx="2" fill="#042f2e" />
    </svg>
  );
}

function ProjectMini() {
  return (
    <svg viewBox="0 0 100 80" className="size-10 drop-shadow-xs" fill="none">
      <defs>
        <radialGradient id="dashGreenGrad" cx="30%" cy="25%" r="75%">
          <stop offset="0%" stopColor="#bef264" />
          <stop offset="60%" stopColor="#84cc16" />
          <stop offset="100%" stopColor="#4d7c0f" />
        </radialGradient>
      </defs>
      <circle cx="35" cy="46" r="16" fill="url(#dashGreenGrad)" />
      <circle cx="65" cy="46" r="16" fill="url(#dashGreenGrad)" />
      <circle cx="42" cy="34" r="17" fill="url(#dashGreenGrad)" />
      <circle cx="58" cy="34" r="17" fill="url(#dashGreenGrad)" />
      <circle cx="43" cy="39" r="4" fill="#151617" />
      <circle cx="41.5" cy="37.5" r="1.5" fill="#ffffff" />
      <circle cx="57" cy="39" r="4" fill="#151617" />
      <circle cx="55.5" cy="37.5" r="1.5" fill="#ffffff" />
    </svg>
  );
}

function AiTeammatesWidget() {
  const [activeAgent, setActiveAgent] = useState("Beacon");
  const [response, setResponse] = useState<string | null>(null);

  const agents = [
    { name: "Beacon", role: "Work Graph Copilot", component: BeaconMini, tag: "Copilot" },
    { name: "Launch Coordinator", role: "Predictable Releases", component: LaunchMini, tag: "Releases" },
    { name: "Portfolio Advisor", role: "Risk Detection", component: PortfolioMini, tag: "Portfolio" },
    { name: "Compliance Manager", role: "Audit Guard", component: ComplianceMini, tag: "Compliance" },
    { name: "Project Manager", role: "Sprint Operations", component: ProjectMini, tag: "Sprints" },
  ];

  const handleAsk = (_query: string) => {
    setResponse("__coming_soon__");
  };

  const currentAgent = agents.find((a) => a.name === activeAgent) ?? agents[0];
  const AgentIcon = currentAgent.component;

  return (
    <Card className="overflow-hidden border border-border/80 bg-surface p-5.5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-surface-2 p-1 border border-border/60 shadow-xs">
            <AgentIcon />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[14px] font-bold text-foreground">{currentAgent.name}</span>
              <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[10px] font-bold text-accent-ink">
                AI Teammate
              </span>
            </div>
            <p className="text-[12px] text-muted">{currentAgent.role} · Contextual Work Graph active</p>
          </div>
        </div>

        {/* Agent Selectors matching Landing Page Creatures */}
        <div className="flex flex-wrap items-center gap-1.5">
          {agents.map((ag) => (
            <button
              key={ag.name}
              type="button"
              onClick={() => {
                setActiveAgent(ag.name);
                setResponse(null);
              }}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer",
                activeAgent === ag.name
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-surface-2 text-muted hover:bg-surface-2/80 hover:text-foreground"
              )}
            >
              {ag.name}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted font-medium">Quick prompts:</span>
          <button
            type="button"
            className="rounded-full border border-border bg-surface px-3 py-1 text-[11.5px] font-medium text-foreground hover:bg-surface-2 transition-colors cursor-pointer"
            onClick={() => handleAsk("Check active blockers")}
          >
            Check active blockers
          </button>
          <button
            type="button"
            className="rounded-full border border-border bg-surface px-3 py-1 text-[11.5px] font-medium text-foreground hover:bg-surface-2 transition-colors cursor-pointer"
            onClick={() => handleAsk("Summarize client deliverables")}
          >
            Summarize client deliverables
          </button>
          <button
            type="button"
            className="rounded-full border border-border bg-surface px-3 py-1 text-[11.5px] font-medium text-foreground hover:bg-surface-2 transition-colors cursor-pointer"
            onClick={() => handleAsk("Analyze sprint velocity")}
          >
            Analyze sprint velocity
          </button>
        </div>

        {response === "__coming_soon__" && (
          <div className="mt-3.5 rounded-2xl border border-border bg-surface-2/60 p-4 text-xs leading-relaxed text-muted">
            <p className="text-[12.5px]">AI Teammates are coming soon. This feature is not yet connected to a live backend.</p>
          </div>
        )}
      </div>
    </Card>
  );
}

const muted = (text?: string) => <span className="hidden text-xs text-muted sm:inline">{text}</span>;

function OrgStatsBar({ stats }: { stats: NonNullable<Dashboard["orgStats"]> }) {
  const tiles = [
    { label: "Ongoing Projects", value: stats.ongoingProjects, total: stats.totalProjects, icon: FolderKanban, href: "/projects", color: "text-blue-500", bg: "bg-blue-500/10" },
    { label: "Total Open Tasks", value: stats.totalTasks, icon: ListTodo, href: "/projects", color: "text-violet-500", bg: "bg-violet-500/10" },
    { label: "Overdue Tasks", value: stats.overdueTasks, icon: CircleAlert, href: "/projects", color: stats.overdueTasks > 0 ? "text-danger" : "text-emerald-500", bg: stats.overdueTasks > 0 ? "bg-danger/10" : "bg-emerald-500/10", danger: stats.overdueTasks > 0 },
    { label: "Unassigned Tasks", value: stats.unassignedTasks, icon: Users, href: "/projects", color: stats.unassignedTasks > 0 ? "text-amber-500" : "text-emerald-500", bg: stats.unassignedTasks > 0 ? "bg-amber-500/10" : "bg-emerald-500/10", warn: stats.unassignedTasks > 0 },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {tiles.map((t) => {
        const Icon = t.icon;
        return (
          <Link key={t.label} href={t.href} className="group relative overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-card">
            <div className={cn("mb-3 flex size-9 items-center justify-center rounded-xl", t.bg)}>
              <Icon className={cn("size-4.5", t.color)} />
            </div>
            <div className={cn("text-[28px] font-bold leading-none tracking-tight", t.color)}>{t.value.toLocaleString()}</div>
            <div className="mt-1.5 flex items-center justify-between gap-1">
              <span className="text-xs text-muted">{t.label}</span>
              {"total" in t && t.total !== undefined && (
                <span className="text-[11px] text-muted tabular-nums">of {t.total}</span>
              )}
            </div>
          </Link>
        );
      })}
    </div>
  );
}

export default function DashboardPage() {
  const { me, hasRole } = useAuth();
  const { data, error, loading } = useApi<Dashboard>(me && !me.user.isExternal ? "/reports/dashboard" : null);

  if (me?.user.isExternal) return <ClientHome />;
  if (loading || !data) return error ? <ErrorText error={error} /> : <Spinner />;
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
              <PrivateNotepad key={me?.user._id} userId={me?.user._id ?? "anonymous"} />
            </div>
          </div>
        </Section>
      ),
    });
  }

  const ordered = [...sections.filter((x) => x.primary), ...sections.filter((x) => !x.primary)];

  return (
    <div className="space-y-10">
      <div className="animate-rise relative overflow-hidden rounded-3xl border border-white/[0.06] bg-obsidian px-6 py-8 text-white shadow-pop md:px-10 md:py-11">
        <div className="hero-glow pointer-events-none absolute -top-48 left-1/2 size-[560px] -translate-x-1/2" />
        <div className="dot-grid-dark pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/50">{formattedToday()}</div>
            <h1 className="mt-3 max-w-2xl text-[34px] leading-[1.06] font-bold tracking-[-0.04em] text-white md:text-[46px]">
              {greeting()}, {me?.user.name.split(" ")[0] ?? "there"}
            </h1>
            <p className="mt-3 max-w-lg text-sm leading-6 text-white/65">Here&apos;s a quick overview of everything happening across your projects today.</p>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#fbe2e7] px-4 py-2 text-[12.5px] font-semibold text-[#901f37]">
                {data.myWork.open} open task{data.myWork.open === 1 ? "" : "s"}
              </span>
              <span className="rounded-full bg-white/[0.08] px-4 py-2 text-[12.5px] font-semibold text-white/85">
                {data.portfolio?.total ?? data.projects?.length ?? data.managedProjects?.length ?? 0} active projects
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-semibold",
                  (data.blockedItems?.length ?? 0) > 0 ? "bg-amber-400/15 text-amber-300" : "bg-emerald-400/15 text-emerald-300",
                )}
              >
                <span className={cn("size-1.5 rounded-full", (data.blockedItems?.length ?? 0) > 0 ? "bg-amber-300" : "bg-emerald-300")} />
                {(data.blockedItems?.length ?? 0) > 0 ? `${data.blockedItems?.length} blocked` : "Zero blockers"}
              </span>
            </div>
          </div>
          <Link
            href="/my-work"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-[13px] font-semibold text-[#101113] shadow-sm transition-all hover:-translate-y-0.5 hover:bg-white/90"
          >
            <CheckCircle2 className="size-4 text-[#f06a6a]" />
            <span>View my tasks</span>
          </Link>
        </div>
      </div>

      {data.orgStats && <OrgStatsBar stats={data.orgStats} />}

      <AiTeammatesWidget />

      {noProjects && !client && (
        <Card className="dot-grid bg-surface-2/60 p-6 shadow-none">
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
              <Link key={s.href} href={s.href} className="group rounded-2xl border border-border bg-surface p-4 transition-all hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-card">
                <span className="flex size-7 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent-ink">{s.step}</span>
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
