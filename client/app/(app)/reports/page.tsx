"use client";

import Link from "next/link";
import { useState } from "react";
import { ExportMenu } from "@/components/export-menu";
import { Badge, Card, Empty, ErrorText, Field, Input, PageHeader, Select, Spinner, Table, Tabs, Td, cn, formatDate, labelize } from "@/components/ui";
import type { Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/use-api";
import type { Client, Progress, Project, User, Workspace } from "@/lib/types";

type PortfolioRow = {
  _id: string;
  code: string;
  name: string;
  type: string;
  status: string;
  health: string;
  owner?: string;
  projectManager?: string;
  dueDate?: string;
  progress: Progress;
  milestones: { total: number; completed: number; late: number };
};

type Portfolio = {
  summary: { total: number; byType: Record<string, number>; byStatus: Record<string, number>; byHealth: Record<string, number> };
  groupBy: string;
  groups: { key: string; count: number; percentComplete: number; overdueItems: number; lateMilestones: number }[];
  projects: PortfolioRow[];
};

type WorkloadRow = {
  userId: string;
  name: string;
  capacityHoursPerWeek: number;
  weeks: { weekStart: string; assignedHours: number; overCapacity: boolean }[];
};

const healthTone: Record<string, string> = { on_track: "green", at_risk: "amber", off_track: "red" };

export default function ReportsPage() {
  const [tab, setTab] = useState("portfolio");
  return (
    <div>
      <PageHeader title="Reports" description="Portfolio health and team workload across your projects." />
      <Tabs
        tabs={[
          { value: "portfolio", label: "Portfolio" },
          { value: "workload", label: "Workload" },
          { value: "exports", label: "Exports" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "portfolio" ? <PortfolioTab /> : tab === "workload" ? <WorkloadTab /> : <ExportsTab />}
    </div>
  );
}

function ExportRow({ title, description, path, fileName, query }: { title: string; description: string; path: string; fileName: string; query?: Record<string, string> }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div>
        <div className="font-medium">{title}</div>
        <div className="text-xs text-muted">{description}</div>
      </div>
      <ExportMenu path={path} fileName={fileName} query={query} size="sm" />
    </div>
  );
}

function ExportsTab() {
  const { me, can } = useAuth();
  const internal = !me?.user.isExternal;
  const projects = useApi<Paged<Project>>("/projects", { limit: 100 });
  const [projectId, setProjectId] = useState("");
  const project = projects.data?.items.find((p) => p._id === projectId);

  return (
    <div className="space-y-4">
      <p className="text-muted">Every export is available as CSV, Excel or PDF, respects your field-level permissions and is recorded in the audit log.</p>
      <Card>
        <div className="border-b px-4 py-3 font-medium">Personal and organization</div>
        <div className="divide-y">
          <ExportRow title="My work" description="Open items assigned to you across all projects." path="/reports/my-work/export" fileName="my-work" />
          {can("user.view") && <ExportRow title="People directory" description="Users in your organization. Phone numbers are included only if you can manage users." path="/reports/users/export" fileName="users" />}
        </div>
      </Card>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <span className="font-medium">Project exports</span>
          <div className="w-72">
            <Select value={projectId} onChange={(e) => setProjectId(e.target.value)} placeholder="Select a project" options={(projects.data?.items ?? []).map((p) => ({ value: p._id, label: `${p.code} · ${p.name}` }))} />
          </div>
        </div>
        {!project ? (
          <Empty text="Choose a project to see its exports." />
        ) : (
          <div className="divide-y">
            <ExportRow title="Work items" description="All visible work items, including custom fields for internal users." path={`/reports/projects/${project._id}/work-items/export`} fileName={`${project.code}-work-items`} />
            <ExportRow title="Milestones" description="Milestones and phases with completion and billing status." path={`/reports/projects/${project._id}/milestones/export`} fileName={`${project.code}-milestones`} />
            {internal && <ExportRow title="Time logs" description="Logged hours for the whole project team." path={`/reports/projects/${project._id}/time-logs/export`} fileName={`${project.code}-time-logs`} />}
            {internal && <ExportRow title="Financial summary" description="Budget, burn and margin figures you are permitted to see." path={`/reports/projects/${project._id}/financials/export`} fileName={`${project.code}-financial-summary`} />}
          </div>
        )}
      </Card>
    </div>
  );
}

function friendly(error: string | null) {
  if (!error) return null;
  return /permission|forbidden/i.test(error) ? "You don't have access to this report." : error;
}

function ProgressBar({ percent, tone }: { percent: number; tone?: "danger" | "success" }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-surface-2">
        <div className={cn("h-full rounded-full", tone === "danger" ? "bg-danger" : tone === "success" ? "bg-success" : "bg-accent")} style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
      </div>
      <span className="text-xs tabular-nums text-muted">{percent}%</span>
    </div>
  );
}

function Breakdown({ title, counts, total, tones }: { title: string; counts: Record<string, number>; total: number; tones?: Record<string, string> }) {
  const colors: Record<string, string> = { green: "bg-success", amber: "bg-warning", red: "bg-danger" };
  return (
    <Card className="p-4">
      <div className="mb-3 text-xs font-medium text-muted">{title}</div>
      <div className="space-y-2">
        {Object.entries(counts).length === 0 && <div className="text-xs text-muted">No data</div>}
        {Object.entries(counts).map(([key, count]) => (
          <div key={key}>
            <div className="mb-1 flex justify-between text-xs">
              <span>{labelize(key)}</span>
              <span className="tabular-nums text-muted">{count}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div className={cn("h-full rounded-full", colors[tones?.[key] ?? ""] ?? "bg-accent")} style={{ width: `${total ? (count / total) * 100 : 0}%` }} />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function PortfolioTab() {
  const [workspaceId, setWorkspaceId] = useState("");
  const [clientId, setClientId] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [health, setHealth] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [projectManagerId, setProjectManagerId] = useState("");
  const [groupBy, setGroupBy] = useState("status");
  const query = { workspaceId, clientId, type, status, health, ownerId, projectManagerId };
  const { data, error, loading } = useApi<Portfolio>("/reports/portfolio", { ...query, groupBy });
  const workspaces = useApi<Workspace[]>("/workspaces");
  const clients = useApi<Client[]>("/clients");
  const users = useApi<Paged<User>>("/users", { limit: 100, isExternal: "false", status: "active" });
  const people = (users.data?.items ?? []).map((u) => ({ value: u._id, label: u.name }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-48">
          <Field label="Workspace">
            <Select value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)} placeholder="All workspaces" options={(workspaces.data ?? []).map((w) => ({ value: w._id, label: w.name }))} />
          </Field>
        </div>
        <div className="w-48">
          <Field label="Client">
            <Select value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="All clients" options={(clients.data ?? []).map((c) => ({ value: c._id, label: c.name }))} />
          </Field>
        </div>
        <div className="w-40">
          <Field label="Type">
            <Select value={type} onChange={(e) => setType(e.target.value)} placeholder="All types" options={["product", "service"]} />
          </Field>
        </div>
        <div className="w-40">
          <Field label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All (not archived)" options={["draft", "planned", "active", "on_hold", "completed", "cancelled", "archived"].map((v) => ({ value: v, label: labelize(v) }))} />
          </Field>
        </div>
        <div className="w-36">
          <Field label="Health">
            <Select value={health} onChange={(e) => setHealth(e.target.value)} placeholder="Any health" options={["on_track", "at_risk", "off_track"].map((v) => ({ value: v, label: labelize(v) }))} />
          </Field>
        </div>
        {people.length > 0 && (
          <>
            <div className="w-44">
              <Field label="Owner">
                <Select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} placeholder="Any owner" options={people} />
              </Field>
            </div>
            <div className="w-44">
              <Field label="Project manager">
                <Select value={projectManagerId} onChange={(e) => setProjectManagerId(e.target.value)} placeholder="Any PM" options={people} />
              </Field>
            </div>
          </>
        )}
        <div className="ml-auto">
          <ExportMenu path="/reports/portfolio/export" fileName="portfolio" query={query} />
        </div>
      </div>
      <ErrorText error={friendly(error)} />
      {loading && !data ? (
        <Spinner />
      ) : data ? (
        <>
          <div className="grid gap-3 md:grid-cols-4">
            <Card className="p-4">
              <div className="text-xs text-muted">Projects</div>
              <div className="mt-1 text-3xl font-semibold tabular-nums">{data.summary.total}</div>
            </Card>
            <Breakdown title="By health" counts={data.summary.byHealth} total={data.summary.total} tones={healthTone} />
            <Breakdown title="By status" counts={data.summary.byStatus} total={data.summary.total} />
            <Breakdown title="By type" counts={data.summary.byType} total={data.summary.total} />
          </div>
          <Card>
            <div className="flex items-center justify-between gap-3 border-b px-4 py-2.5">
              <span className="font-medium">Summary by {labelize(data.groupBy)}</span>
              <div className="w-36">
                <Select value={groupBy} onChange={(e) => setGroupBy(e.target.value)} options={["type", "status", "health"].map((v) => ({ value: v, label: `Group by ${v}` }))} />
              </div>
            </div>
            {data.groups.length === 0 ? (
              <Empty text="No projects match these filters" />
            ) : (
              <table className="w-full text-left">
                <thead className="border-b bg-surface-2/60 text-xs text-muted">
                  <tr>
                    <th className="px-4 py-2 font-medium">{labelize(data.groupBy)}</th>
                    <th className="px-4 py-2 font-medium">Projects</th>
                    <th className="px-4 py-2 font-medium">Avg. progress</th>
                    <th className="px-4 py-2 font-medium">Overdue items</th>
                    <th className="px-4 py-2 font-medium">Late milestones</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.groups.map((g) => (
                    <tr key={g.key}>
                      <Td>{data.groupBy === "health" ? <Badge tone={healthTone[g.key]}>{g.key}</Badge> : <Badge>{g.key}</Badge>}</Td>
                      <Td className="tabular-nums">{g.count}</Td>
                      <Td>
                        <ProgressBar percent={g.percentComplete} />
                      </Td>
                      <Td className={cn("tabular-nums", g.overdueItems > 0 && "text-danger")}>{g.overdueItems}</Td>
                      <Td className={cn("tabular-nums", g.lateMilestones > 0 && "text-danger")}>{g.lateMilestones}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          <Table head={["Code", "Name", "Type", "Status", "Health", "Owner", "PM", "Due", "Progress", "Milestones"]} empty={data.projects.length === 0}>
            {data.projects.map((p) => (
              <tr key={p._id} className="hover:bg-surface-2/50">
                <Td>
                  <Link href={`/projects/${p._id}`} className="font-mono text-xs font-medium text-accent hover:underline">
                    {p.code}
                  </Link>
                </Td>
                <Td className="font-medium">{p.name}</Td>
                <Td>
                  <Badge tone="blue">{p.type}</Badge>
                </Td>
                <Td>
                  <Badge>{p.status}</Badge>
                </Td>
                <Td>
                  <Badge tone={healthTone[p.health]}>{p.health}</Badge>
                </Td>
                <Td>{p.owner ?? "—"}</Td>
                <Td>{p.projectManager ?? "—"}</Td>
                <Td className="whitespace-nowrap">{formatDate(p.dueDate)}</Td>
                <Td>
                  <ProgressBar percent={p.progress.percent} />
                  {p.progress.overdue > 0 && <div className="mt-0.5 text-xs text-danger">{p.progress.overdue} overdue</div>}
                </Td>
                <Td className="whitespace-nowrap tabular-nums">
                  {p.milestones.completed}/{p.milestones.total}
                  {p.milestones.late > 0 && <span className="ml-2 text-xs text-danger">{p.milestones.late} late</span>}
                </Td>
              </tr>
            ))}
          </Table>
        </>
      ) : null}
    </div>
  );
}

function WorkloadTab() {
  const [projectId, setProjectId] = useState("");
  const [from, setFrom] = useState("");
  const [weeks, setWeeks] = useState(4);
  const { data, error, loading } = useApi<WorkloadRow[]>("/reports/workload", { projectId, from, weeks });
  const projects = useApi<Paged<Project>>("/projects", { limit: 100 });
  const columns = data?.[0]?.weeks.map((w) => w.weekStart) ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-60">
          <Field label="Project">
            <Select value={projectId} onChange={(e) => setProjectId(e.target.value)} placeholder="All active projects" options={(projects.data?.items ?? []).map((p) => ({ value: p._id, label: `${p.code} · ${p.name}` }))} />
          </Field>
        </div>
        <div className="w-44">
          <Field label="From">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
        </div>
        <div className="w-28">
          <Field label="Weeks">
            <Input type="number" min={1} max={12} value={weeks} onChange={(e) => setWeeks(Math.min(12, Math.max(1, Number(e.target.value) || 1)))} />
          </Field>
        </div>
        <div className="ml-auto flex items-center gap-3 text-xs text-muted">
          <span className="flex items-center gap-1">
            <span className="h-3 w-3 rounded-sm bg-accent/25" /> Within capacity
          </span>
          <span className="flex items-center gap-1">
            <span className="h-3 w-3 rounded-sm bg-danger/30" /> Over capacity
          </span>
        </div>
      </div>
      <ErrorText error={friendly(error)} />
      {loading && !data ? (
        <Spinner />
      ) : data && data.length === 0 ? (
        <Card>
          <Empty text="No assigned open work with due dates in this window." />
        </Card>
      ) : data ? (
        <Card className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="border-b bg-surface-2/60 text-xs text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">Person</th>
                <th className="px-4 py-2.5 font-medium">Capacity</th>
                {columns.map((c) => (
                  <th key={c} className="px-2 py-2.5 text-center font-medium whitespace-nowrap">
                    {formatDate(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.map((row) => (
                <tr key={row.userId}>
                  <Td className="font-medium whitespace-nowrap">{row.name}</Td>
                  <Td className="text-muted tabular-nums whitespace-nowrap">{row.capacityHoursPerWeek}h/wk</Td>
                  {row.weeks.map((w) => {
                    const ratio = row.capacityHoursPerWeek ? w.assignedHours / row.capacityHoursPerWeek : 0;
                    return (
                      <td key={w.weekStart} className="px-2 py-2">
                        <div
                          title={`${w.assignedHours}h of ${row.capacityHoursPerWeek}h`}
                          className={cn(
                            "rounded-md px-2 py-1.5 text-center text-xs font-medium tabular-nums",
                            w.overCapacity ? "bg-danger/25 text-danger" : w.assignedHours === 0 ? "bg-surface-2 text-muted" : ratio > 0.75 ? "bg-accent/30" : ratio > 0.4 ? "bg-accent/20" : "bg-accent/10",
                          )}
                        >
                          {w.assignedHours}h
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}
    </div>
  );
}
