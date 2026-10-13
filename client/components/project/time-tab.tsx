"use client";

import { useEffect, useState } from "react";
import { ApiError, api, download, errorMessage } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";
import type { Binding, Project, TimeLog } from "@/lib/types";
import { refName } from "@/lib/types";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Spinner, Stat, Table, Td, formatDate } from "@/components/ui";

type Totals = { approved: number; submitted: number; draft: number; rejected: number; billableApproved: number };
type Summary = { totals: Totals; byUser: (Totals & { userId: string })[] };

const hours = (value: number) => `${Math.round(value * 100) / 100}h`;

export function TimeTab({ project }: { project: Project }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "forbidden" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const members = useApi<Binding[]>(`/projects/${project._id}/members`);
  const logs = useApi<TimeLog[]>(state === "ready" ? `/projects/${project._id}/time-logs` : null, { from, to });
  const exporting = useAction();

  useEffect(() => {
    let active = true;
    setState("loading");
    api<Summary>(`/projects/${project._id}/time-summary`)
      .then((data) => {
        if (!active) return;
        setSummary(data);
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
        <Empty text="You don't have access to team time" />
      </Card>
    );
  if (state === "error") return <ErrorText error={error} />;

  const names = new Map<string, string>();
  for (const b of Array.isArray(members.data) ? members.data : []) if (b.userId?._id) names.set(b.userId._id, b.userId.name ?? b.userId.email ?? "");
  for (const log of logs.data ?? []) if (log.userId && typeof log.userId === "object") names.set(log.userId._id, log.userId.name ?? "");
  const totals = summary!.totals;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Approved" value={hours(totals.approved)} />
        <Stat label="Submitted" value={hours(totals.submitted)} />
        <Stat label="Draft" value={hours(totals.draft)} />
        <Stat label="Rejected" value={hours(totals.rejected)} />
        <Stat label="Billable approved" value={hours(totals.billableApproved)} />
      </div>

      <div>
        <h3 className="mb-2 font-semibold">By person</h3>
        <Table head={["Person", "Approved", "Submitted", "Draft", "Rejected", "Billable approved"]} empty={!summary!.byUser.length}>
          {summary!.byUser.map((row) => (
            <tr key={row.userId}>
              <Td className="font-medium">{names.get(row.userId) || "Unknown user"}</Td>
              <Td className="tabular-nums">{hours(row.approved)}</Td>
              <Td className="tabular-nums">{hours(row.submitted)}</Td>
              <Td className="tabular-nums">{hours(row.draft)}</Td>
              <Td className="tabular-nums">{hours(row.rejected)}</Td>
              <Td className="tabular-nums">{hours(row.billableApproved)}</Td>
            </tr>
          ))}
        </Table>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h3 className="font-semibold">Time logs</h3>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="From">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="To">
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
            <Button
              variant="secondary"
              disabled={exporting.busy}
              onClick={() => exporting.run(() => download(`/reports/projects/${project._id}/time-logs/export`, `${project.code}-time-logs.csv`, { from, to }))}
            >
              {exporting.busy ? "Exporting…" : "Export CSV"}
            </Button>
          </div>
        </div>
        <ErrorText error={logs.error ?? exporting.error} />
        {logs.loading && !logs.data ? (
          <Spinner />
        ) : (
          <Table head={["Date", "Person", "Work item", "Description", "Hours", "Billable", "Status"]} empty={!logs.data?.length}>
            {logs.data?.map((log) => (
              <tr key={log._id}>
                <Td className="whitespace-nowrap">{formatDate(log.date)}</Td>
                <Td>{refName(log.userId)}</Td>
                <Td>
                  {typeof log.workItemId === "object" && log.workItemId ? (
                    <span>
                      <span className="text-muted">{log.workItemId.key}</span> {log.workItemId.title}
                    </span>
                  ) : (
                    "—"
                  )}
                </Td>
                <Td className="max-w-xs truncate text-muted">{log.description || "—"}</Td>
                <Td className="tabular-nums">{hours(log.hours)}</Td>
                <Td>{log.billable ? "Yes" : "No"}</Td>
                <Td>
                  <Badge>{log.status}</Badge>
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </div>
    </div>
  );
}
