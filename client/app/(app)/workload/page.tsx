"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import { Card, Empty, ErrorText, PageHeader, Select, Spinner, cn, formatDate } from "@/components/ui";
import { useApi } from "@/lib/use-api";

type Person = {
  userId: string;
  name: string;
  designation?: string;
  capacity: number;
  weeks: { hours: number; percent: number; capacity: number; leaveDays: number }[];
  openItems: number;
  overdue: number;
  unestimated: number;
  unscheduledHours: number;
  items: { _id: string; key: string; title: string; project?: string; dueDate?: string; estimateHours?: number }[];
};

function tone(percent: number) {
  if (percent > 100) return "bg-danger/85 text-white";
  if (percent >= 80) return "bg-amber-400/80 text-foreground";
  if (percent > 0) return "bg-emerald-500/70 text-white";
  return "bg-surface-2 text-muted";
}

export default function WorkloadPage() {
  const [weeks, setWeeks] = useState("4");
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<string | null>(null);
  const { data, error, loading } = useApi<{ weeks: string[]; people: Person[] }>("/insights/workload", { weeks });

  const people = (data?.people ?? []).filter((p) => filter === "all" || (filter === "over" ? p.weeks.some((w) => w.percent > 100) : p.weeks.every((w) => w.percent < 50)));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Workload"
        description="Who is overloaded or free in the coming weeks, based on open tasks' remaining estimates against each person's weekly capacity."
        actions={
          <>
            <Select value={filter} onChange={(e) => setFilter(e.target.value)} options={[{ value: "all", label: "Everyone" }, { value: "over", label: "Overloaded" }, { value: "free", label: "Has free time" }]} className="w-40" />
            <Select value={weeks} onChange={(e) => setWeeks(e.target.value)} options={["2", "4", "6", "8", "12"].map((w) => ({ value: w, label: `Next ${w} weeks` }))} className="w-40" />
          </>
        }
      />
      <ErrorText error={error} />
      {loading && !data ? (
        <Spinner />
      ) : !people.length ? (
        <Card>
          <Empty text={data?.people.length ? "Nobody matches this filter." : "No people to show."} />
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted">
                <th className="px-4 py-2.5 font-medium">Person</th>
                {data!.weeks.map((w) => (
                  <th key={w} className="px-1.5 py-2.5 text-center font-medium">
                    {formatDate(w)}
                  </th>
                ))}
                <th className="px-4 py-2.5 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {people.map((p) => (
                <Fragment key={p.userId}>
                  <tr className="cursor-pointer hover:bg-surface-2/50" onClick={() => setOpen(open === p.userId ? null : p.userId)}>
                    <td className="px-4 py-2.5">
                      <div className="font-medium">{p.name}</div>
                      <div className="text-xs text-muted">
                        {p.designation ?? "—"} · {p.capacity}h/week
                      </div>
                    </td>
                    {p.weeks.map((w, i) => (
                      <td key={i} className="px-1.5 py-2.5">
                        <div className={cn("mx-auto flex h-9 w-16 flex-col items-center justify-center rounded-lg text-[11px] font-semibold leading-tight", tone(w.percent))} title={`${w.hours}h of ${w.capacity}h available${w.leaveDays ? ` · ${w.leaveDays} day(s) leave` : ""}`}>
                          <span>{w.capacity === 0 && w.hours === 0 ? "away" : `${w.percent > 999 ? ">999" : w.percent}%`}</span>
                          <span className="font-normal opacity-80">{w.hours}h{w.leaveDays ? ` · ${w.leaveDays}d off` : ""}</span>
                        </div>
                      </td>
                    ))}
                    <td className="px-4 py-2.5 text-xs text-muted">
                      {[`${p.openItems} open`, p.overdue && `${p.overdue} overdue`, p.unestimated && `${p.unestimated} without estimate`, p.unscheduledHours && `${p.unscheduledHours}h with no due date`].filter(Boolean).join(" · ")}
                    </td>
                  </tr>
                  {open === p.userId && (
                    <tr>
                      <td colSpan={data!.weeks.length + 2} className="bg-surface-2/40 px-4 py-3">
                        {p.items.length === 0 ? (
                          <span className="text-xs text-muted">No tasks due in this period.</span>
                        ) : (
                          <div className="grid gap-1.5 sm:grid-cols-2">
                            {p.items.map((i) => (
                              <Link key={i._id} href={`/work-items/${i._id}`} className="flex items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-surface">
                                <span className="font-mono text-muted">{i.key}</span>
                                <span className="flex-1 truncate">{i.title}</span>
                                <span className={cn("text-muted", i.dueDate && new Date(i.dueDate) < new Date() && "font-semibold text-danger")}>{formatDate(i.dueDate)}</span>
                                <span className="w-10 text-right tabular-nums text-muted">{i.estimateHours ? `${i.estimateHours}h` : "—"}</span>
                              </Link>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap gap-4 border-t border-border px-4 py-2.5 text-[11px] text-muted">
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded bg-emerald-500/70" /> under 80%</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded bg-amber-400/80" /> 80–100%</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded bg-danger/85" /> over capacity</span>
            <span>Capacity drops for approved leave and holidays. Click a person to see their upcoming tasks.</span>
          </div>
        </Card>
      )}
    </div>
  );
}
