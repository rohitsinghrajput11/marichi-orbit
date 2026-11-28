"use client";

import { Download, Mail, Plus, Settings2 } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, Select, Spinner, Table, Td, Textarea, formatDate, formatMoney, localToday } from "@/components/ui";
import { api, download, money, type Paged } from "@/lib/api";
import type { Project } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";

type Invoice = {
  _id: string;
  number: string;
  status: "draft" | "sent" | "paid" | "void";
  source: "milestones" | "hours";
  currency: string;
  total: string;
  approval?: { count: number; required: number; remaining: number; complete: boolean };
  approvalRule?: string;
  issueDate: string;
  dueDate: string;
  clientId?: { _id: string; name: string };
  projectId?: { _id: string; code: string; name: string };
};

type Milestone = { _id: string; name: string; dueDate?: string; completedAt?: string; billingAmount?: string };

type InvoiceDetails = { address?: string; taxId?: string; bankDetails?: string; defaultTaxPercent?: number; paymentTermsDays?: number };

const TONE: Record<string, string> = { draft: "gray", sent: "blue", paid: "green", void: "red" };

function CreateInvoiceModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const projects = useApi<Paged<Project>>("/projects", { type: "service", limit: 100 });
  const [projectId, setProjectId] = useState("");
  const [source, setSource] = useState<"milestones" | "hours">("milestones");
  const milestones = useApi<Milestone[]>(projectId && source === "milestones" ? `/projects/${projectId}/billable-milestones` : null);
  const [picked, setPicked] = useState<string[]>([]);
  const today = localToday();
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const [tax, setTax] = useState("");
  const [notes, setNotes] = useState("");
  const [includeExpenses, setIncludeExpenses] = useState(true);
  const expenses = useApi<{ _id: string; description: string; amount: string }[]>(projectId ? `/projects/${projectId}/billable-expenses` : null);
  const { busy, error, run } = useAction();
  const project = projects.data?.items.find((p) => p._id === projectId);
  const currency = project?.serviceDetails?.currency ?? "INR";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const options = { taxPercent: tax === "" ? undefined : Number(tax), notes: notes || undefined, includeExpenses: includeExpenses && !!expenses.data?.length };
      if (source === "milestones") await api("/invoices/from-milestones", { body: { projectId, milestoneIds: picked, ...options } });
      else await api("/invoices/from-hours", { body: { projectId, from, to: `${to}T23:59:59.999Z`, ...options } });
      onCreated();
    });
  };

  return (
    <Modal open onClose={onClose} title="New invoice" wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project">
            <Select
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                setPicked([]);
              }}
              required
              placeholder="Select service project"
              options={(projects.data?.items ?? []).filter((p) => p.clientId).map((p) => ({ value: p._id, label: `${p.code} · ${p.name}` }))}
            />
          </Field>
          <Field label="Bill for">
            <Select
              value={source}
              onChange={(e) => setSource(e.target.value as "milestones" | "hours")}
              options={[
                { value: "milestones", label: "Completed billing milestones" },
                { value: "hours", label: "Approved billable hours (rate card)" },
              ]}
            />
          </Field>
        </div>

        {projectId && source === "milestones" && (
          <div>
            <div className="mb-2 text-xs font-medium text-muted">Milestones ready to invoice</div>
            {milestones.loading ? (
              <Spinner />
            ) : !milestones.data?.length ? (
              <div className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted">No completed billing milestones waiting for an invoice.</div>
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border">
                {milestones.data.map((m) => (
                  <label key={m._id} className="flex cursor-pointer items-center gap-3 px-3 py-2">
                    <input type="checkbox" checked={picked.includes(m._id)} onChange={(e) => setPicked(e.target.checked ? [...picked, m._id] : picked.filter((x) => x !== m._id))} />
                    <span className="flex-1 font-medium">{m.name}</span>
                    <span className="text-xs text-muted">done {formatDate(m.completedAt)}</span>
                    <span className="tabular-nums">{formatMoney(money(m.billingAmount), currency)}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}

        {source === "hours" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="From">
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required />
            </Field>
            <Field label="To">
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} required />
            </Field>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tax % (optional)" hint="Leave empty to use your default">
            <Input type="number" min="0" max="100" step="0.01" value={tax} onChange={(e) => setTax(e.target.value)} />
          </Field>
        </div>
        {!!expenses.data?.length && (
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={includeExpenses} onChange={(e) => setIncludeExpenses(e.target.checked)} />
            Also bill {expenses.data.length} approved expense{expenses.data.length === 1 ? "" : "s"} ({formatMoney(expenses.data.reduce((s, x) => s + (money(x.amount) ?? 0), 0), currency)})
          </label>
        )}
        <Field label="Notes on the invoice (optional)">
          <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" disabled={busy || !projectId || (source === "milestones" && picked.length === 0)}>
            {busy ? "Creating…" : "Create invoice"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function SettingsModal({ onClose }: { onClose: () => void }) {
  const org = useApi<{ invoiceDetails?: InvoiceDetails }>("/organizations/current");
  const [form, setForm] = useState<InvoiceDetails | null>(null);
  const { busy, error, run } = useAction();
  const value = form ?? org.data?.invoiceDetails ?? {};
  const set = (patch: InvoiceDetails) => setForm({ ...value, ...patch });

  return (
    <Modal open onClose={onClose} title="Invoice settings" wide>
      {org.loading ? (
        <Spinner />
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api("/organizations/current", { method: "PATCH", body: { invoiceDetails: { ...value, defaultTaxPercent: Number(value.defaultTaxPercent ?? 0), paymentTermsDays: Number(value.paymentTermsDays ?? 15) } } });
              onClose();
            });
          }}
        >
          <Field label="Your company address (shown on invoices)">
            <Textarea rows={3} value={value.address ?? ""} onChange={(e) => set({ address: e.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Your tax ID / GSTIN">
              <Input value={value.taxId ?? ""} onChange={(e) => set({ taxId: e.target.value })} />
            </Field>
            <Field label="Default tax %">
              <Input type="number" min="0" max="100" step="0.01" value={value.defaultTaxPercent ?? 18} onChange={(e) => set({ defaultTaxPercent: Number(e.target.value) })} />
            </Field>
            <Field label="Payment terms (days)">
              <Input type="number" min="0" max="365" value={value.paymentTermsDays ?? 15} onChange={(e) => set({ paymentTermsDays: Number(e.target.value) })} />
            </Field>
          </div>
          <Field label="Bank / payment details">
            <Textarea rows={3} value={value.bankDetails ?? ""} onChange={(e) => set({ bankDetails: e.target.value })} placeholder="Bank name, account number, IFSC, UPI…" />
          </Field>
          <ErrorText error={org.error ?? error} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="accent" disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function InvoicesTab() {
  const [status, setStatus] = useState("");
  const { data, error, loading, reload } = useApi<Invoice[]>("/invoices", { status });
  const [creating, setCreating] = useState(false);
  const [settings, setSettings] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const action = useAction();

  const act = (invoice: Invoice, path: string, body?: unknown, message?: string) =>
    action.run(async () => {
      const res = await api<{ sentTo?: string }>(`/invoices/${invoice._id}/${path}`, { body: body ?? {} });
      setNotice(message ?? (res?.sentTo ? `${invoice.number} emailed to ${res.sentTo}` : null));
      reload();
    });

  const emailTo = (invoice: Invoice) => {
    const to = prompt(`Email ${invoice.number} to (leave empty to use the client's billing email):`, "");
    if (to === null) return;
    act(invoice, "email", to ? { to } : {});
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select value={status} onChange={(e) => setStatus(e.target.value)} options={["draft", "sent", "paid", "void"]} placeholder="All invoices" className="w-40" />
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setSettings(true)}>
            <Settings2 className="size-4" /> Invoice settings
          </Button>
          <Button variant="accent" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> New invoice
          </Button>
        </div>
      </div>
      <ErrorText error={error ?? action.error} />
      {notice && <div className="rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-xs font-medium">{notice}</div>}
      {loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <Card>
          <Empty text="No invoices yet. Create one from completed billing milestones or approved hours." />
        </Card>
      ) : (
        <Table head={["Number", "Client", "Project", "Issued", "Due", "Total", "Status", ""]}>
          {data.map((inv) => (
            <tr key={inv._id}>
              <Td className="font-mono text-xs font-medium">{inv.number}</Td>
              <Td>{inv.clientId?.name ?? "—"}</Td>
              <Td className="text-xs text-muted">{inv.projectId ? `${inv.projectId.code} · ${inv.projectId.name}` : "—"}</Td>
              <Td className="whitespace-nowrap">{formatDate(inv.issueDate)}</Td>
              <Td className={`whitespace-nowrap ${inv.status === "sent" && new Date(inv.dueDate) < new Date() ? "font-semibold text-danger" : ""}`}>{formatDate(inv.dueDate)}</Td>
              <Td className="tabular-nums font-medium">{formatMoney(money(inv.total), inv.currency)}</Td>
              <Td>
                <Badge tone={TONE[inv.status]}>{inv.status}</Badge>
                {inv.status === "draft" && inv.approval && inv.approval.required > 0 && (
                  <div className={`mt-0.5 text-[11px] ${inv.approval.complete ? "text-emerald-600 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"}`} title={inv.approvalRule ? `Rule: ${inv.approvalRule}` : undefined}>
                    {inv.approval.complete ? "✓ approved" : `needs approval ${inv.approval.count}/${inv.approval.required}`}
                  </div>
                )}
              </Td>
              <Td>
                <div className="flex justify-end gap-1">
                  <Button size="sm" variant="ghost" title="Download PDF" onClick={() => action.run(() => download(`/invoices/${inv._id}/pdf`, `${inv.number}.pdf`))}>
                    <Download className="size-3.5" />
                  </Button>
                  {inv.status !== "void" && inv.status !== "paid" && (
                    <Button size="sm" variant="ghost" title="Email to client" disabled={action.busy} onClick={() => emailTo(inv)}>
                      <Mail className="size-3.5" />
                    </Button>
                  )}
                  {inv.status === "draft" && inv.approval && !inv.approval.complete && (
                    <Button size="sm" variant="accent" disabled={action.busy} onClick={() => act(inv, "approve", {}, `${inv.number} approved`)}>
                      Approve
                    </Button>
                  )}
                  {(inv.status === "draft" || inv.status === "sent") && (
                    <Button size="sm" variant="secondary" disabled={action.busy} onClick={() => act(inv, "status", { status: "paid" }, `${inv.number} marked as paid`)}>
                      Mark paid
                    </Button>
                  )}
                  {inv.status !== "void" && inv.status !== "paid" && (
                    <Button size="sm" variant="ghost" className="text-danger" disabled={action.busy} onClick={() => confirm(`Void ${inv.number}? Its milestones and hours can be invoiced again.`) && act(inv, "status", { status: "void" }, `${inv.number} voided`)}>
                      Void
                    </Button>
                  )}
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {creating && (
        <CreateInvoiceModal
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            setNotice("Invoice created as a draft. Download the PDF or email it to the client.");
            reload();
          }}
        />
      )}
      {settings && <SettingsModal onClose={() => setSettings(false)} />}
    </div>
  );
}
