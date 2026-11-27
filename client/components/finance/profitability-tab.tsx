"use client";

import Link from "next/link";
import { useState } from "react";
import { Card, Empty, ErrorText, Select, Spinner, Stat, Table, Td, cn, formatMoney, labelize } from "@/components/ui";
import { money } from "@/lib/api";
import { useApi } from "@/lib/use-api";

type Row = {
  projectId: string;
  code: string;
  name: string;
  client?: string;
  status: string;
  currency: string;
  billingModel?: string;
  contractValue: string;
  revenue: string;
  cost: string;
  expenses?: string;
  margin: string;
  marginPercent: number | null;
  hours: number;
  budgetBurnPercent: number | null;
  invoiced: number;
  paid: number;
  missingRates: number;
};

export function ProfitabilityTab() {
  const [status, setStatus] = useState("");
  const { data, error, loading } = useApi<Row[]>("/insights/profitability", { status });
  const rows = data ?? [];
  const currency = rows[0]?.currency ?? "INR";
  const sum = (key: "revenue" | "cost" | "margin") => rows.reduce((s, r) => s + (money(r[key]) ?? 0), 0);
  const revenue = sum("revenue");
  const margin = sum("margin");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Select value={status} onChange={(e) => setStatus(e.target.value)} options={["planned", "active", "on_hold", "completed"]} placeholder="All open & completed" className="w-48" />
        <span className="text-xs text-muted">Cost uses rate card cost rates × approved hours. Revenue is the contract value for fixed-price projects and billed hours for time & material.</span>
      </div>
      <ErrorText error={error && /permission/i.test(error) ? "You don't have access to profitability." : error} />
      {loading && !data ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <Card>
          <Empty text="No service projects to show." />
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Revenue" value={formatMoney(revenue, currency)} sub={`${rows.length} projects`} />
            <Stat label="Cost" value={formatMoney(sum("cost"), currency)} />
            <Stat label="Margin" value={formatMoney(margin, currency)} sub={revenue ? `${Math.round((margin / revenue) * 1000) / 10}% overall` : undefined} />
          </div>
          <Table head={["Project", "Client", "Model", "Revenue", "Cost", "of which expenses", "Margin", "Margin %", "Hours", "Invoiced", "Paid"]}>
            {rows.map((r) => (
              <tr key={r.projectId}>
                <Td>
                  <Link href={`/projects/${r.projectId}`} className="font-medium hover:text-accent">
                    <span className="mr-1.5 font-mono text-xs text-muted">{r.code}</span>
                    {r.name}
                  </Link>
                  {r.missingRates > 0 && <div className="text-[11px] text-warning">{r.missingRates} time entries have no rate</div>}
                </Td>
                <Td className="text-muted">{r.client ?? "—"}</Td>
                <Td className="text-xs text-muted">{r.billingModel ? labelize(r.billingModel) : "—"}</Td>
                <Td className="tabular-nums">{formatMoney(money(r.revenue), r.currency)}</Td>
                <Td className="tabular-nums">{formatMoney(money(r.cost), r.currency)}</Td>
                <Td className="tabular-nums text-muted">{formatMoney(money(r.expenses ?? "0"), r.currency)}</Td>
                <Td className={cn("tabular-nums font-medium", (money(r.margin) ?? 0) < 0 && "text-danger")}>{formatMoney(money(r.margin), r.currency)}</Td>
                <Td className={cn("tabular-nums font-semibold", r.marginPercent === null ? "text-muted" : r.marginPercent < 0 ? "text-danger" : r.marginPercent < 20 ? "text-warning" : "text-success")}>
                  {r.marginPercent === null ? "—" : `${r.marginPercent}%`}
                </Td>
                <Td className="tabular-nums">{r.hours}</Td>
                <Td className="tabular-nums">{formatMoney(r.invoiced, r.currency)}</Td>
                <Td className="tabular-nums">{formatMoney(r.paid, r.currency)}</Td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </div>
  );
}
