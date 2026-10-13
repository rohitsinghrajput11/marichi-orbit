"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, PageHeader, Select, Spinner, Table, Tabs, Td, cn, formatDate, labelize } from "@/components/ui";
import { download, type Paged } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";
import type { Client, Progress, Project, Workspace } from "@/lib/types";

type PortfolioRow = {
  _id: string;
  code: string;
  name: string;
  type: string;
  status: string;
  health: string;
  owner?: string;
  dueDate?: string;
  progress: Progress;
  milestones: { total: number; completed: number; late: number };
};

type Portfolio = {
  summary: { total: number; byType: Record<string, number>; byStatus: Record<string, number>; byHealth: Record<string, number> };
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
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "portfolio" ? <PortfolioTab /> : <WorkloadTab />}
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
        <div className={cn("h-full rounded-full", tone === "danger" ? "bg-danger" : tone === "success" ? "bg-success" : "bg-primary")} style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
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
              <div className={cn("h-full rounded-full", colors[tones?.[key] ?? ""] ?? "bg-primary")} style={{ width: `${total ? (count / total) * 100 : 0}%` }} />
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
  const query = { workspaceId, clientId, type };
  const { data, error, loading } = useApi<Portfolio>("/reports/portfolio", query);
  const workspaces = useApi<Workspace[]>("/workspaces");
  const clients = useApi<Client[]>("/clients");
  const exporter = useAction();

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
        <div className="ml-auto">
          <Button variant="secondary" disabled={exporter.busy} onClick={() => exporter.run(() => download("/reports/portfolio/export", "portfolio.csv", query))}>
            {exporter.busy ? "Exporting…" : "Export CSV"}
          </Button>
        </div>
      </div>
      <ErrorText error={exporter.error} />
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
          <Table head={["Code", "Name", "Type", "Status", "Health", "Owner", "Due", "Progress", "Milestones"]} empty={data.projects.length === 0}>
            {data.projects.map((p) => (
              <tr key={p._id} className="hover:bg-surface-2/50">
                <Td>
                  <Link href={`/projects/${p._id}`} className="font-mono text-xs font-medium text-primary hover:underline">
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
            <span className="h-3 w-3 rounded-sm bg-primary/25" /> Within capacity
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
                            w.overCapacity ? "bg-danger/25 text-danger" : w.assignedHours === 0 ? "bg-surface-2 text-muted" : ratio > 0.75 ? "bg-primary/30" : ratio > 0.4 ? "bg-primary/20" : "bg-primary/10",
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
