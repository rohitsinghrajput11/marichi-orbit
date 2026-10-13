"use client";

import Link from "next/link";
import { Badge, Card, Empty, ErrorText, PageHeader, Spinner, Stat, cn, formatDate, labelize } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/use-api";
import type { Progress, WorkItem } from "@/lib/types";

type ProjectRow = { _id: string; code: string; name: string; status?: string; health?: string; progress: Progress };

type Dashboard = {
  myWork: { open: number; overdue: number; dueThisWeek: number };
  pendingTimesheetApprovals?: number;
  billingMilestonesReady?: number;
  managedProjects?: ProjectRow[];
  projects?: ProjectRow[];
  portfolio?: { total: number; byStatus: Record<string, number>; byHealth: Record<string, number>; byType: Record<string, number> };
  budgetAlerts?: { _id: string; code: string; highestThreshold: number }[];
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
      <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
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
              <div className={cn("h-full rounded-full", color[tones?.[key] ?? ""] ?? "bg-primary")} style={{ width: `${(value / max) * 100}%` }} />
            </div>
            <span className="w-6 text-right tabular-nums">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { me } = useAuth();
  const { data, error, loading } = useApi<Dashboard>("/reports/dashboard");
  const work = useApi<WorkItem[]>("/work-items/my-work");

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorText error={error ?? "Could not load dashboard"} />;

  const items = (work.data ?? []).slice(0, 8);
  const noProjects = data.portfolio ? data.portfolio.total === 0 : !data.managedProjects?.length && !data.projects?.length && data.myWork.open === 0;

  return (
    <div className="space-y-6">
      <PageHeader title={`${greeting()}, ${me?.user.name.split(" ")[0] ?? ""}`} description="Here is what is happening across your work today." />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        <Stat label="Open work items" value={data.myWork.open} />
        <Stat label="Overdue" value={<span className={data.myWork.overdue ? "text-danger" : ""}>{data.myWork.overdue}</span>} />
        <Stat label="Due this week" value={data.myWork.dueThisWeek} />
        {data.pendingTimesheetApprovals !== undefined && <Stat label="Timesheets to approve" value={data.pendingTimesheetApprovals} />}
        {data.billingMilestonesReady !== undefined && <Stat label="Milestones ready to bill" value={data.billingMilestonesReady} />}
      </div>

      {noProjects && (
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
              <Link key={s.href} href={s.href} className="rounded-lg border p-4 hover:border-primary/50 hover:bg-surface-2/60">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">{s.step}</span>
                <div className="mt-2 font-medium">{s.title}</div>
                <div className="mt-0.5 text-xs text-muted">{s.text}</div>
              </Link>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <div className="flex items-center justify-between border-b px-4 py-3">
              <span className="font-medium">My work</span>
              <Link href="/my-work" className="text-xs text-primary hover:underline">
                View all
              </Link>
            </div>
            {work.loading ? (
              <Spinner />
            ) : work.error ? (
              <div className="p-4">
                <ErrorText error={work.error} />
              </div>
            ) : items.length === 0 ? (
              <Empty text="Nothing assigned to you. Enjoy the calm." />
            ) : (
              <div className="divide-y">
                {items.map((w) => (
                  <Link key={w._id} href={`/work-items/${w._id}`} className={cn("flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2/60", w.overdue && "bg-danger/5")}>
                    <span className="w-24 shrink-0 font-mono text-xs text-muted">{w.key}</span>
                    <span className="min-w-0 flex-1 truncate">{w.title}</span>
                    {w.project && <span className="hidden text-xs text-muted sm:inline">{w.project}</span>}
                    <Badge>{w.status}</Badge>
                    <span className={cn("w-24 text-right text-xs", w.overdue ? "font-medium text-danger" : "text-muted")}>{w.dueDate ? formatDate(w.dueDate) : "No due date"}</span>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          {data.managedProjects && <ProjectList title="Projects I manage" projects={data.managedProjects} />}
          {data.projects && <ProjectList title="My projects" projects={data.projects} />}
        </div>

        <div className="space-y-6">
          {data.portfolio && (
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
          )}

          {data.budgetAlerts && (
            <Card>
              <div className="border-b px-4 py-3 font-medium">Budget alerts</div>
              {data.budgetAlerts.length === 0 ? (
                <Empty text="No budget alerts" />
              ) : (
                <div className="divide-y">
                  {data.budgetAlerts.map((a) => (
                    <Link key={a._id} href={`/projects/${a._id}`} className="flex items-center justify-between px-4 py-2.5 hover:bg-surface-2/60">
                      <span className="font-mono text-xs">{a.code}</span>
                      <Badge tone={a.highestThreshold >= 100 ? "red" : "amber"}>{`${a.highestThreshold}% of budget`}</Badge>
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
