"use client";

import { useState } from "react";
import { InvoicesTab } from "@/components/finance/invoices-tab";
import { ProfitabilityTab } from "@/components/finance/profitability-tab";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, Stat, Table, Tabs, Td, cn, formatDate, formatMoney, localToday, toDateInput } from "@/components/ui";
import { api, download, money, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import type { Client, Project, RateCard, User, Workspace } from "@/lib/types";

type UtilizationRow = {
  userId: string;
  name: string;
  designation?: string;
  totalHours: number;
  billableHours: number;
  capacityHours: number;
  utilizationPercent: number;
  billablePercent: number | null;
};

type BillableSummary = {
  from: string;
  to: string;
  showMoney: boolean;
  clients: { clientId: string; client?: string; billableHours: number; nonBillableHours: number; projects: number }[];
};

type InvoiceRow = {
  client: string;
  projectCode: string;
  sowId?: string;
  date: string;
  person: string;
  designation?: string;
  workItem?: string;
  description?: string;
  hours: number;
  rate: string;
  amount: string;
  currency: string;
};

type Invoice = { client: string; rows: InvoiceRow[]; totalHours: number; totalAmount: string };

function friendly(error: string | null) {
  if (!error) return null;
  return /permission|forbidden/i.test(error) ? "You don't have access to this view." : error;
}

function Bar({ percent: raw, tone }: { percent: number | null; tone?: "success" | "primary" }) {
  if (raw === null || raw === undefined) return <span className="text-xs text-muted">—</span>;
  const percent = raw;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-28 overflow-hidden rounded-full bg-surface-2">
        <div className={cn("h-full rounded-full", percent > 100 ? "bg-danger" : tone === "success" ? "bg-success" : "bg-accent")} style={{ width: `${Math.min(100, percent)}%` }} />
      </div>
      <span className="w-10 text-xs tabular-nums text-muted">{percent}%</span>
    </div>
  );
}

export default function FinancePage() {
  const { can } = useAuth();
  const tabs = [
    can("report.view.financial") && { value: "utilization", label: "Utilization" },
    can("report.view.financial") && { value: "billable", label: "Billable summary" },
    can("rate.view") && { value: "rates", label: "Rate cards" },
    can("invoice.export") && { value: "invoices", label: "Invoices" },
    can("report.view.financial") && { value: "profit", label: "Profitability" },
    can("invoice.export") && { value: "invoice", label: "Billable hours export" },
  ].filter((t): t is { value: string; label: string } => !!t);
  const [selected, setSelected] = useState("");
  const tab = tabs.some((t) => t.value === selected) ? selected : tabs[0]?.value;

  return (
    <div>
      <PageHeader title="Finance" description="Invoices, profitability, utilization, billable hours and rate cards." />
      {tabs.length === 0 ? (
        <Card>
          <Empty text="You don't have access to finance reports. Ask an administrator if you need it." />
        </Card>
      ) : (
        <>
          <Tabs tabs={tabs} value={tab ?? ""} onChange={setSelected} />
          {tab === "utilization" && <UtilizationTab />}
          {tab === "billable" && <BillableTab />}
          {tab === "rates" && <RateCardsTab />}
          {tab === "invoice" && <InvoiceTab />}
          {tab === "invoices" && <InvoicesTab />}
          {tab === "profit" && <ProfitabilityTab />}
        </>
      )}
    </div>
  );
}

function UtilizationTab() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const { data, error, loading } = useApi<UtilizationRow[]>("/finance/utilization", { from, to, workspaceId });
  const workspaces = useApi<Workspace[]>("/workspaces");
  const total = (data ?? []).reduce((s, r) => s + r.totalHours, 0);
  const billable = (data ?? []).reduce((s, r) => s + r.billableHours, 0);
  const capacity = (data ?? []).reduce((s, r) => s + r.capacityHours, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Field label="From">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
        </div>
        <div className="w-44">
          <Field label="To">
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
        <div className="w-52">
          <Field label="Workspace">
            <Select value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)} placeholder="All workspaces" options={(workspaces.data ?? []).map((w) => ({ value: w._id, label: w.name }))} />
          </Field>
        </div>
      </div>
      <ErrorText error={friendly(error)} />
      {data && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Logged hours" value={Math.round(total)} sub={`of ${Math.round(capacity)}h capacity`} />
          <Stat label="Utilization" value={`${capacity ? Math.round((total / capacity) * 100) : 0}%`} />
          <Stat label="Billable" value={`${total ? Math.round((billable / total) * 100) : 0}%`} sub={`${Math.round(billable)}h billable`} />
        </div>
      )}
      {loading && !data ? (
        <Spinner />
      ) : data ? (
        <Table head={["Person", "Designation", "Logged", "Billable", "Capacity", "Utilization", "Billable %"]} empty={data.length === 0}>
          {data.map((r) => (
            <tr key={r.userId}>
              <Td className="font-medium">{r.name}</Td>
              <Td className="text-muted">{r.designation ?? "—"}</Td>
              <Td className="tabular-nums">{r.totalHours}h</Td>
              <Td className="tabular-nums">{r.billableHours}h</Td>
              <Td className="tabular-nums text-muted">{r.capacityHours}h</Td>
              <Td>
                <Bar percent={r.utilizationPercent} />
              </Td>
              <Td>
                <Bar percent={r.billablePercent} tone="success" />
              </Td>
            </tr>
          ))}
        </Table>
      ) : null}
    </div>
  );
}

function BillableTab() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const { data, error, loading } = useApi<BillableSummary>("/finance/billable-summary", { from, to });
  const rows = data?.clients ?? [];
  const billable = rows.reduce((s, r) => s + r.billableHours, 0);
  const nonBillable = rows.reduce((s, r) => s + r.nonBillableHours, 0);
  const projects = rows.reduce((s, r) => s + r.projects, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Field label="From">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
        </div>
        <div className="w-44">
          <Field label="To">
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
        {data && (
          <div className="pb-2 text-xs text-muted">
            Showing {formatDate(data.from)} – {formatDate(data.to)}
          </div>
        )}
      </div>
      <ErrorText error={friendly(error)} />
      {data && (
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="Clients" value={rows.length} />
          <Stat label="Service projects" value={projects} />
          <Stat label="Billable hours" value={Math.round(billable)} />
          <Stat label="Non-billable hours" value={Math.round(nonBillable)} />
        </div>
      )}
      {loading && !data ? (
        <Spinner />
      ) : data ? (
        <Table head={["Client", "Projects", "Billable", "Non-billable", "Billable share"]} empty={rows.length === 0}>
          {rows.map((r) => {
            const total = r.billableHours + r.nonBillableHours;
            return (
              <tr key={r.clientId}>
                <Td className="font-medium">{r.client ?? "No client"}</Td>
                <Td className="tabular-nums">{r.projects}</Td>
                <Td className="tabular-nums">{r.billableHours}h</Td>
                <Td className="tabular-nums">{r.nonBillableHours}h</Td>
                <Td>
                  <Bar percent={total ? Math.round((r.billableHours / total) * 100) : 0} tone="success" />
                </Td>
              </tr>
            );
          })}
        </Table>
      ) : null}
    </div>
  );
}

type EntryForm = { mode: "user" | "designation"; userId: string; designation: string; billRate: string; costRate: string; effectiveFrom: string; effectiveTo: string };

const blankEntry = (): EntryForm => ({ mode: "designation", userId: "", designation: "", billRate: "", costRate: "", effectiveFrom: localToday(), effectiveTo: "" });

function RateCardsTab() {
  const { can } = useAuth();
  const { data, error, loading, reload } = useApi<RateCard[]>("/rate-cards");
  const projects = useApi<Paged<Project>>("/projects", { limit: 100, type: "service" });
  const users = useApi<Paged<User>>("/users", { limit: 100, status: "active" });
  const [editing, setEditing] = useState<RateCard | "new" | null>(null);
  const action = useAction();
  const manage = can("rate.manage");
  const projectName = (id?: string) => {
    if (!id) return "Organization-wide";
    const p = projects.data?.items.find((x) => x._id === id);
    return p ? `${p.code} · ${p.name}` : "Project";
  };
  const userName = (id?: string) => users.data?.items.find((u) => u._id === id)?.name ?? "User";

  const act = (path: string) => action.run(async () => {
    await api(path, { method: "POST" });
    await reload();
  });

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        {manage && <Button onClick={() => setEditing("new")}>New rate card</Button>}
      </div>
      <ErrorText error={action.error} />
      <ErrorText error={friendly(error)} />
      {loading && !data ? (
        <Spinner />
      ) : data && data.length === 0 ? (
        <Card>
          <Empty text="No rate cards yet." />
        </Card>
      ) : (
        <div className="space-y-3">
          {(data ?? []).map((card) => (
            <Card key={card._id} className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{card.name}</span>
                    <Badge tone={card.status === "active" ? "green" : card.status === "pending_approval" ? "amber" : "gray"}>{card.status}</Badge>
                    {card.pendingChange && <Badge tone="amber">change awaiting approval</Badge>}
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    {card.currency} · {card.entries ? projectName(card.projectId) : `${card.entryCount ?? 0} entries (aggregate view)`}
                  </div>
                </div>
                {manage && (
                  <div className="flex gap-2">
                    {card.entries && (
                      <Button size="sm" variant="secondary" onClick={() => setEditing(card.pendingChange ? { ...card, name: card.pendingChange.name ?? card.name, entries: card.pendingChange.entries } : card)}>
                        Edit
                      </Button>
                    )}
                    {(card.status === "pending_approval" || card.pendingChange) && (
                      <Button size="sm" disabled={action.busy} onClick={() => act(`/rate-cards/${card._id}/approve`)}>
                        {card.pendingChange ? "Approve change" : "Approve"}
                      </Button>
                    )}
                    {card.pendingChange && (
                      <Button size="sm" variant="ghost" disabled={action.busy} onClick={() => confirm("Discard the pending change?") && act(`/rate-cards/${card._id}/discard-change`)}>
                        Discard change
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" className="text-danger" disabled={action.busy} onClick={() => confirm(`Retire ${card.name}?`) && act(`/rate-cards/${card._id}/retire`)}>
                      Retire
                    </Button>
                  </div>
                )}
              </div>
              {card.entries ? (
                <table className="w-full text-left">
                  <thead className="text-xs text-muted">
                    <tr>
                      {["Applies to", "Bill rate", "Cost rate", "Effective from", "Effective to"].map((h) => (
                        <th key={h} className="px-4 py-2 font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y border-t">
                    {card.entries.map((e) => (
                      <tr key={e._id}>
                        <Td>{e.userId ? userName(e.userId) : <span>{e.designation}</span>}</Td>
                        <Td className="tabular-nums">{formatMoney(money(e.billRate), card.currency)}</Td>
                        <Td className="tabular-nums">{e.costRate === undefined ? <span className="text-muted">Hidden</span> : formatMoney(money(e.costRate), card.currency)}</Td>
                        <Td>{formatDate(e.effectiveFrom)}</Td>
                        <Td>{formatDate(e.effectiveTo)}</Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
              {card.entries && card.pendingChange && (
                <div className="border-t border-amber-500/30 bg-amber-500/5">
                  <div className="px-4 pt-3 text-xs font-semibold text-foreground">
                    Proposed change{card.pendingChange.name && card.pendingChange.name !== card.name ? ` (rename to "${card.pendingChange.name}")` : ""} · current rates stay in use until approved
                  </div>
                  <table className="w-full text-left">
                    <tbody className="divide-y">
                      {card.pendingChange.entries.map((e, i) => (
                        <tr key={e._id ?? i}>
                          <Td>{e.userId ? userName(e.userId) : <span>{e.designation}</span>}</Td>
                          <Td className="tabular-nums">{formatMoney(money(e.billRate), card.currency)}</Td>
                          <Td className="tabular-nums">{e.costRate === undefined ? <span className="text-muted">Hidden</span> : formatMoney(money(e.costRate), card.currency)}</Td>
                          <Td>{formatDate(e.effectiveFrom)}</Td>
                          <Td>{formatDate(e.effectiveTo)}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {card.entries ? null : (
                <div className="grid grid-cols-3 gap-3 p-4">
                  <div>
                    <div className="text-xs text-muted">Average bill rate</div>
                    <div className="font-medium tabular-nums">{formatMoney(money(card.averageBillRate), card.currency)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted">Average cost rate</div>
                    <div className="font-medium tabular-nums">{formatMoney(money(card.averageCostRate), card.currency)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted">Entries</div>
                    <div className="font-medium tabular-nums">{card.entryCount ?? 0}</div>
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      {editing && (
        <RateCardModal
          card={editing === "new" ? null : editing}
          projects={projects.data?.items ?? []}
          users={users.data?.items ?? []}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function RateCardModal({ card, projects, users, onClose, onSaved }: { card: RateCard | null; projects: Project[]; users: User[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(card?.name ?? "");
  const [projectId, setProjectId] = useState(card?.projectId ?? "");
  const [currency, setCurrency] = useState(card?.currency ?? "INR");
  const [entries, setEntries] = useState<EntryForm[]>(
    card?.entries?.length
      ? card.entries.map((e) => ({
          mode: e.userId ? "user" : "designation",
          userId: e.userId ?? "",
          designation: e.designation ?? "",
          billRate: e.billRate ?? "",
          costRate: e.costRate ?? "",
          effectiveFrom: toDateInput(e.effectiveFrom),
          effectiveTo: toDateInput(e.effectiveTo),
        }))
      : [blankEntry()],
  );
  const { busy, error, run } = useAction();

  const update = (i: number, patch: Partial<EntryForm>) => setEntries((list) => list.map((e, idx) => (idx === i ? { ...e, ...patch } : e)));

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const payload = entries.map((e) => ({
      ...(e.mode === "user" ? { userId: e.userId } : { designation: e.designation.trim() }),
      billRate: e.billRate,
      costRate: e.costRate,
      effectiveFrom: e.effectiveFrom,
      ...(e.effectiveTo ? { effectiveTo: e.effectiveTo } : {}),
    }));
    run(async () => {
      if (card) await api(`/rate-cards/${card._id}`, { method: "PATCH", body: { name, entries: payload } });
      else await api("/rate-cards", { body: { name, currency: currency.toUpperCase(), entries: payload, ...(projectId ? { projectId } : {}) } });
      onSaved();
    });
  };

  return (
    <Modal open onClose={onClose} title={card ? "Edit rate card" : "New rate card"} wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <Field label="Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Project" hint={card ? "Project and currency can't be changed after creation" : undefined}>
              <Select disabled={!!card} value={projectId} onChange={(e) => setProjectId(e.target.value)} placeholder="Organization-wide" options={projects.map((p) => ({ value: p._id, label: `${p.code} · ${p.name}` }))} />
            </Field>
          </div>
          <Field label="Currency">
            <Input disabled={!!card} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} maxLength={3} pattern="[A-Za-z]{3}" required />
          </Field>
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-muted">Entries</span>
            <Button type="button" size="sm" variant="secondary" onClick={() => setEntries((l) => [...l, blankEntry()])}>
              Add entry
            </Button>
          </div>
          <div className="space-y-3">
            {entries.map((e, i) => (
              <div key={i} className="rounded-md border bg-surface-2/40 p-3">
                <div className="grid gap-2 sm:grid-cols-6">
                  <div className="sm:col-span-2">
                    <Field label="Applies to">
                      <Select value={e.mode} onChange={(ev) => update(i, { mode: ev.target.value as EntryForm["mode"] })} options={[{ value: "designation", label: "Designation" }, { value: "user", label: "Specific person" }]} />
                    </Field>
                  </div>
                  <div className="sm:col-span-4">
                    {e.mode === "user" ? (
                      <Field label="Person">
                        <Select value={e.userId} onChange={(ev) => update(i, { userId: ev.target.value })} placeholder="Select person" options={users.map((u) => ({ value: u._id, label: u.name }))} required />
                      </Field>
                    ) : (
                      <Field label="Designation">
                        <Input value={e.designation} onChange={(ev) => update(i, { designation: ev.target.value })} placeholder="e.g. Senior Engineer" required maxLength={100} />
                      </Field>
                    )}
                  </div>
                  <div className="sm:col-span-3">
                    <Field label="Bill rate">
                      <Input inputMode="decimal" pattern="\d+(\.\d{1,2})?" value={e.billRate} onChange={(ev) => update(i, { billRate: ev.target.value })} required />
                    </Field>
                  </div>
                  <div className="sm:col-span-3">
                    <Field label="Cost rate">
                      <Input inputMode="decimal" pattern="\d+(\.\d{1,2})?" value={e.costRate} onChange={(ev) => update(i, { costRate: ev.target.value })} required />
                    </Field>
                  </div>
                  <div className="sm:col-span-3">
                    <Field label="Effective from">
                      <Input type="date" value={e.effectiveFrom} onChange={(ev) => update(i, { effectiveFrom: ev.target.value })} required />
                    </Field>
                  </div>
                  <div className="sm:col-span-3">
                    <Field label="Effective to">
                      <Input type="date" value={e.effectiveTo} onChange={(ev) => update(i, { effectiveTo: ev.target.value })} />
                    </Field>
                  </div>
                </div>
                {entries.length > 1 && (
                  <div className="mt-2 text-right">
                    <Button type="button" size="sm" variant="ghost" className="text-danger" onClick={() => setEntries((l) => l.filter((_, idx) => idx !== i))}>
                      Remove
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs text-muted">Saving sends the card for approval by a second Finance Manager or Super Admin.</p>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function InvoiceTab() {
  const clients = useApi<Client[]>("/clients");
  const today = localToday();
  const monthStart = today.slice(0, 8) + "01";
  const [clientId, setClientId] = useState("");
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [format, setFormat] = useState("csv");
  const [result, setResult] = useState<Invoice | null>(null);
  const { busy, error, run } = useAction();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const query = { clientId, from, to, format };
    run(async () => {
      if (format !== "json") {
        await download("/reports/invoice-export", `invoice-hours.${format}`, query);
        setResult(null);
      } else {
        setResult(await api<Invoice>("/finance/invoice-export", { query }));
      }
    });
  };

  const currency = result?.rows[0]?.currency ?? "INR";

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <div className="w-56">
            <Field label="Client">
              <Select value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="Select client" required options={(clients.data ?? []).map((c) => ({ value: c._id, label: c.name }))} />
            </Field>
          </div>
          <div className="w-44">
            <Field label="From">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required />
            </Field>
          </div>
          <div className="w-44">
            <Field label="To">
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} required />
            </Field>
          </div>
          <div className="w-36">
            <Field label="Format">
              <Select value={format} onChange={(e) => setFormat(e.target.value)} options={[{ value: "csv", label: "CSV download" }, { value: "xlsx", label: "Excel download" }, { value: "pdf", label: "PDF download" }, { value: "json", label: "Preview" }]} />
            </Field>
          </div>
          <Button disabled={busy || !clientId}>{busy ? "Working…" : format !== "json" ? "Download" : "Preview"}</Button>
        </form>
      </Card>
      <ErrorText error={friendly(error)} />
      {result && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Client" value={result.client} />
            <Stat label="Billable hours" value={result.totalHours} sub={`${result.rows.length} approved entries`} />
            <Stat label="Total amount" value={formatMoney(money(result.totalAmount), currency)} />
          </div>
          <Table head={["Date", "Project", "SOW", "Person", "Work item", "Description", "Hours", "Rate", "Amount"]} empty={result.rows.length === 0}>
            {result.rows.map((r, i) => (
              <tr key={i}>
                <Td className="whitespace-nowrap">{formatDate(r.date)}</Td>
                <Td className="font-mono text-xs">{r.projectCode}</Td>
                <Td className="text-muted">{r.sowId ?? "—"}</Td>
                <Td>
                  <div>{r.person}</div>
                  {r.designation && <div className="text-xs text-muted">{r.designation}</div>}
                </Td>
                <Td className="font-mono text-xs">{r.workItem ?? "—"}</Td>
                <Td className="max-w-xs truncate text-muted">{r.description ?? "—"}</Td>
                <Td className="tabular-nums">{r.hours}</Td>
                <Td className="tabular-nums">{r.rate ? formatMoney(money(r.rate), r.currency) : <span className="text-warning">No rate</span>}</Td>
                <Td className="tabular-nums font-medium">{formatMoney(money(r.amount), r.currency)}</Td>
              </tr>
            ))}
            {result.rows.length > 0 && (
              <tr className="bg-surface-2/60 font-semibold">
                <Td>Total</Td>
                <Td />
                <Td />
                <Td />
                <Td />
                <Td />
                <Td className="tabular-nums">{result.totalHours}</Td>
                <Td />
                <Td className="tabular-nums">{formatMoney(money(result.totalAmount), currency)}</Td>
              </tr>
            )}
          </Table>
        </>
      )}
    </div>
  );
}
