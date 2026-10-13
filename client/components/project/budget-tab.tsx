"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ApiError, api, errorMessage, money } from "@/lib/api";
import type { Project } from "@/lib/types";
import { Card, Empty, ErrorText, Spinner, Stat, cn, formatDate, formatMoney, labelize } from "@/components/ui";

type ProductBudget = { type: "product"; effort: { totalPoints: number; donePoints: number; estimatedHours: number; approvedHours: number } };

type ServiceBudget = {
  type: "service";
  currency: string;
  hours: { budget: number; approved: number; pending: number; billableApproved: number; remaining: number; burnPercent: number | null };
  burnRateHoursPerWeek: number;
  forecastExhaustionDate: string | null;
  billingModel?: string;
  money?: { contractValue: unknown; budgetAmount: unknown; actualValue: unknown; billedAmount: unknown; burnPercent: number | null };
  margin?: { revenue: unknown; cost: unknown; margin: unknown; marginPercent: number | null };
  missingRates?: number;
};

type Budget = ProductBudget | ServiceBudget;

const h = (value: number) => `${Math.round(value * 10) / 10}h`;
const pct = (value: number | null | undefined) => (value === null || value === undefined ? "—" : `${value}%`);

function burnTone(percent: number) {
  if (percent >= 100) return "bg-danger";
  if (percent >= 80) return "bg-warning";
  return "bg-success";
}

function Bar({ percent }: { percent: number }) {
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
      <div className={cn("h-full rounded-full transition-all", burnTone(percent))} style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 font-semibold">{title}</h3>
      {children}
    </div>
  );
}

export function BudgetTab({ project }: { project: Project }) {
  const [data, setData] = useState<Budget | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "forbidden" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setState("loading");
    api<Budget>(`/projects/${project._id}/budget`)
      .then((result) => {
        if (!active) return;
        setData(result);
        setState("ready");
      })
      .catch((e) => {
        if (!active) return;
        if (e instanceof ApiError && e.status === 403) setState("forbidden");
        else {
          setError(errorMessage(e));
          setState("error");
        }
      });
    return () => {
      active = false;
    };
  }, [project._id]);

  if (state === "loading") return <Spinner />;
  if (state === "forbidden")
    return (
      <Card>
        <Empty text="You don't have access to this project's budget" />
      </Card>
    );
  if (state === "error" || !data) return <ErrorText error={error} />;

  if (data.type === "product") {
    const e = data.effort;
    const pointsPercent = e.totalPoints ? Math.round((e.donePoints / e.totalPoints) * 100) : 0;
    return (
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Story points" value={e.totalPoints} />
          <Stat label="Points done" value={e.donePoints} sub={`${pointsPercent}% complete`} />
          <Stat label="Estimated hours" value={h(e.estimatedHours)} />
          <Stat label="Approved hours" value={h(e.approvedHours)} />
        </div>
        <Card className="p-4">
          <div className="mb-2 flex justify-between text-xs text-muted">
            <span>Points completion</span>
            <span>{pointsPercent}%</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-primary" style={{ width: `${pointsPercent}%` }} />
          </div>
        </Card>
      </div>
    );
  }

  const currency = data.currency || project.serviceDetails?.currency || "INR";
  const fmt = (value: unknown) => formatMoney(money(value), currency);
  const burn = data.hours.burnPercent ?? 0;

  return (
    <div className="flex flex-col gap-6">
      {!!data.missingRates && (
        <div className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-warning">
          {data.missingRates} time log{data.missingRates === 1 ? " has" : "s have"} no matching rate card entry, so money figures may be understated.
        </div>
      )}

      <Section title="Hours">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Budget" value={h(data.hours.budget)} />
          <Stat label="Approved" value={h(data.hours.approved)} sub={`${h(data.hours.billableApproved)} billable`} />
          <Stat label="Pending approval" value={h(data.hours.pending)} />
          <Stat label="Remaining" value={<span className={cn(data.hours.remaining < 0 && "text-danger")}>{h(data.hours.remaining)}</span>} />
        </div>
        <Card className="mt-3 p-4">
          <div className="mb-2 flex justify-between text-xs text-muted">
            <span>Hours burn (approved + pending)</span>
            <span className="font-medium text-foreground">{pct(data.hours.burnPercent)}</span>
          </div>
          <Bar percent={burn} />
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted">
            <span>
              Burn rate: <span className="font-medium text-foreground">{h(data.burnRateHoursPerWeek)}/week</span> (last 4 weeks)
            </span>
            <span>
              Forecast exhaustion: <span className="font-medium text-foreground">{data.forecastExhaustionDate ? formatDate(data.forecastExhaustionDate) : "—"}</span>
            </span>
          </div>
        </Card>
      </Section>

      {data.money && (
        <Section title={`Money${data.billingModel ? ` · ${labelize(data.billingModel)}` : ""}`}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Contract value" value={fmt(data.money.contractValue)} />
            <Stat label="Budget amount" value={fmt(data.money.budgetAmount)} />
            <Stat label="Actual value" value={fmt(data.money.actualValue)} />
            <Stat label="Billed" value={fmt(data.money.billedAmount)} />
          </div>
          <Card className="mt-3 p-4">
            <div className="mb-2 flex justify-between text-xs text-muted">
              <span>Budget burn</span>
              <span className="font-medium text-foreground">{pct(data.money.burnPercent)}</span>
            </div>
            <Bar percent={data.money.burnPercent ?? 0} />
          </Card>
        </Section>
      )}

      {data.margin && (
        <Section title="Margin">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Revenue" value={fmt(data.margin.revenue)} />
            <Stat label="Cost" value={fmt(data.margin.cost)} />
            <Stat label="Margin" value={<span className={cn((money(data.margin.margin) ?? 0) < 0 && "text-danger")}>{fmt(data.margin.margin)}</span>} />
            <Stat label="Margin %" value={pct(data.margin.marginPercent)} />
          </div>
        </Section>
      )}
    </div>
  );
}
