"use client";

import type { ReactNode } from "react";
import { ActivityFeed } from "@/components/project/activity-feed";
import { ClientUpdatesCard } from "@/components/project/client-updates-card";
import { useAuth } from "@/lib/auth";
import { Badge, Card, ErrorText, Field, Input, Select, Spinner, Stat, formatDate, formatDateTime, formatMoney, labelize } from "@/components/ui";
import { money } from "@/lib/api";
import { WORK_ITEM_STATUSES, type CustomFieldDef, type Progress, type Project, type User } from "@/lib/types";
import { useApi } from "@/lib/use-api";

type Summary = {
  progress: Progress;
  statusBreakdown: Record<string, number>;
  milestones: { _id: string; name: string; kind: string; dueDate?: string; status: string; completion: number }[];
  health?: { status: string; reason?: string; updatedAt?: string; auto?: boolean };
  openRisks?: number;
};

type HealthCheck = { status: string; reasons: string[]; progress: number; open: number; overdue: number; blocked: number };

function HealthCheckPanel({ projectId, current }: { projectId: string; current?: string }) {
  const check = useApi<HealthCheck>(`/projects/${projectId}/health-check`);
  if (!check.data) return null;
  const differs = check.data.status !== current;
  return (
    <div className="mt-3 rounded-xl border border-border bg-surface-2/50 p-3 text-xs">
      <div className="mb-1 flex items-center gap-2 font-semibold">
        Automatic check <HealthBadge status={check.data.status} />
        {differs && current && <span className="font-normal text-muted">(differs from current)</span>}
      </div>
      {check.data.reasons.length === 0 ? (
        <p className="text-muted">No warning signs: deadlines, blocked work and budget look fine.</p>
      ) : (
        <ul className="list-disc space-y-0.5 pl-4 text-muted">
          {check.data.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      <p className="mt-1.5 text-[11px] text-muted">Runs daily. It updates the health unless someone set it by hand in the last 7 days, and notifies the PM when things get worse.</p>
    </div>
  );
}

export function ProgressBar({ percent, className }: { percent: number; className?: string }) {
  const value = Math.max(0, Math.min(100, percent));
  return (
    <div className={`h-2 w-full overflow-hidden rounded-full bg-surface-2 ${className ?? ""}`}>
      <div className={`h-full rounded-full transition-all duration-300 ${value === 100 ? "bg-emerald-500" : "bg-accent"}`} style={{ width: `${value}%` }} />
    </div>
  );
}

export function HealthBadge({ status }: { status: string }) {
  const tone = status === "on_track" ? "green" : status === "at_risk" ? "amber" : status === "off_track" ? "red" : status === "completed" || status === "delivered" ? "blue" : "gray";
  return <Badge tone={tone}>{status}</Badge>;
}

export function CustomFieldInputs({ defs, values, onChange, users }: { defs: CustomFieldDef[]; values: Record<string, unknown>; onChange: (values: Record<string, unknown>) => void; users: User[] }) {
  const set = (key: string, value: unknown) => {
    const next = { ...values };
    if (value === "" || value === undefined) delete next[key];
    else next[key] = value;
    onChange(next);
  };
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {defs.map((def) => {
        const value = values[def.key];
        const label = `${def.label}${def.required ? "" : " (optional)"}`;
        if (def.type === "checkbox") {
          return (
            <label key={def.key} className="flex items-center gap-2 self-end pb-2">
              <input type="checkbox" checked={value === true} onChange={(e) => set(def.key, e.target.checked)} />
              <span>{def.label}</span>
            </label>
          );
        }
        return (
          <Field key={def.key} label={label}>
            {def.type === "dropdown" ? (
              <Select value={String(value ?? "")} onChange={(e) => set(def.key, e.target.value)} options={def.options ?? []} placeholder="—" required={def.required} />
            ) : def.type === "user" ? (
              <Select value={String(value ?? "")} onChange={(e) => set(def.key, e.target.value)} options={users.map((u) => ({ value: u._id, label: u.name }))} placeholder="—" required={def.required} />
            ) : def.type === "number" ? (
              <Input type="number" value={value === undefined ? "" : String(value)} onChange={(e) => set(def.key, e.target.value === "" ? undefined : Number(e.target.value))} required={def.required} />
            ) : def.type === "date" ? (
              <Input type="date" value={String(value ?? "").slice(0, 10)} onChange={(e) => set(def.key, e.target.value)} required={def.required} />
            ) : (
              <Input value={String(value ?? "")} onChange={(e) => set(def.key, e.target.value)} required={def.required} />
            )}
          </Field>
        );
      })}
    </div>
  );
}

function customFieldText(def: CustomFieldDef, value: unknown) {
  if (value === undefined || value === null || value === "") return null;
  if (def.type === "checkbox") return value ? "Yes" : "No";
  if (def.type === "date") return formatDate(String(value));
  return String(value);
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5">
      <span className="text-muted">{label}</span>
      <span className="text-right">{children || "—"}</span>
    </div>
  );
}

export function OverviewTab({ project }: { project: Project }) {
  const { data, error, loading } = useApi<Summary>(`/reports/projects/${project._id}/summary`);

  const { me } = useAuth();

  if (loading) return <Spinner />;
  if (error) return <ErrorText error={error} />;
  if (!data) return null;

  const breakdown = [...WORK_ITEM_STATUSES, "submitted_to_client", "accepted"].filter((s) => data.statusBreakdown[s]);
  const breakdownTotal = breakdown.reduce((sum, s) => sum + data.statusBreakdown[s], 0);
  const sd = project.serviceDetails;
  const pd = project.productDetails;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Completion" value={`${data.progress.percent}%`} sub={`${data.progress.done} of ${data.progress.total} items done`} />
        <Stat label="Overdue" value={data.progress.overdue} sub="open items past due" />
        <Stat label="Blocked" value={data.progress.blocked} />
        <Stat label="Open risks" value={data.openRisks ?? "—"} />
      </div>

      <Card className="p-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-medium">Progress</span>
          <span className="text-muted tabular-nums">{data.progress.percent}%</span>
        </div>
        <ProgressBar percent={data.progress.percent} />
        {breakdownTotal > 0 && (
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
            {breakdown.map((s) => (
              <div key={s} className="flex items-center gap-2">
                <Badge>{s}</Badge>
                <span className="tabular-nums">{data.statusBreakdown[s]}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="h-fit p-4">
          <h3 className="mb-3 font-medium">Milestones</h3>
          {data.milestones.length === 0 ? (
            <p className="text-muted">No milestones yet.</p>
          ) : (
            <div className="space-y-3">
              {data.milestones.map((m) => (
                <div key={m._id}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="truncate">
                      {m.name} {m.kind === "phase" && <span className="text-xs text-muted">(phase)</span>}
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-muted">
                      {formatDate(m.dueDate)} <Badge>{m.status}</Badge>
                    </span>
                  </div>
                  <ProgressBar percent={m.completion} />
                </div>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-5">
          {data.health && (
            <Card className="p-4">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="font-medium">Health</h3>
                <HealthBadge status={data.health.status} />
              </div>
              <p className={data.health.reason ? "" : "text-muted"}>{data.health.reason || "No reason recorded."}</p>
              {data.health.updatedAt && (
                <p className="mt-1 text-xs text-muted">
                  {data.health.auto ? "Set by automatic check" : "Updated"} {formatDateTime(data.health.updatedAt)}
                </p>
              )}
              {!me?.user.isExternal && <HealthCheckPanel projectId={project._id} current={data.health.status} />}
            </Card>
          )}

          <Card className="p-4">
            <h3 className="mb-2 font-medium">Details</h3>
            <div className="divide-y">
              <Detail label="Priority">{project.priority && labelize(project.priority)}</Detail>
              <Detail label="Start date">{formatDate(project.startDate)}</Detail>
              <Detail label="Due date">{formatDate(project.dueDate)}</Detail>
              {project.type === "service" ? (
                <>
                  <Detail label="Client">{project.clientName}</Detail>
                  <Detail label="SOW">{sd?.sowId}</Detail>
                  <Detail label="Billing model">{sd?.billingModel && labelize(sd.billingModel)}</Detail>
                  {sd?.contractValue !== undefined && <Detail label="Contract value">{formatMoney(money(sd.contractValue), sd.currency ?? "USD")}</Detail>}
                  {sd?.budgetHours !== undefined && <Detail label="Budget hours">{sd.budgetHours}</Detail>}
                  {sd?.budgetAmount !== undefined && <Detail label="Budget amount">{formatMoney(money(sd.budgetAmount), sd.currency ?? "USD")}</Detail>}
                </>
              ) : (
                <>
                  <Detail label="Product line">{pd?.productLine}</Detail>
                  <Detail label="Release version">{pd?.releaseVersion}</Detail>
                  <Detail label="Target quarter">{pd?.targetQuarter}</Detail>
                  <Detail label="Release cadence">{pd?.releaseCadence}</Detail>
                </>
              )}
              {project.restricted && <Detail label="Access">Restricted</Detail>}
              {(project.customFieldDefs ?? []).map((def) => (
                <Detail key={def.key} label={def.label}>
                  {def.type !== "user" && customFieldText(def, project.customFields?.[def.key])}
                  {def.type === "user" && project.customFields?.[def.key] ? "Assigned" : null}
                </Detail>
              ))}
            </div>
          </Card>

          {project.type === "service" && project.clientId && !me?.user.isExternal && <ClientUpdatesCard project={project} />}

          {project.description && (
            <Card className="p-4">
              <h3 className="mb-2 font-medium">Description</h3>
              <p className="whitespace-pre-wrap">{project.description}</p>
            </Card>
          )}
        </div>
      </div>

      <ActivityFeed projectId={project._id} />
    </div>
  );
}
