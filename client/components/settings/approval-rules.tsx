"use client";

import { ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, Select, Spinner, formatMoney } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";

type Rule = { _id: string; name: string; entity: "expense" | "invoice"; minAmount: number; currency?: string; approvalsRequired: number; approverRoles: string[]; active: boolean };

const ROLES = [
  { code: "FN", label: "Finance" },
  { code: "SA", label: "Super admin" },
  { code: "OA", label: "Org admin" },
  { code: "EX", label: "Executive" },
  { code: "PG", label: "Program manager" },
  { code: "AM", label: "Account manager" },
  { code: "PM", label: "Project manager" },
];

function RuleModal({ rule, onClose, onSaved }: { rule?: Rule; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    name: rule?.name ?? "",
    entity: rule?.entity ?? "expense",
    minAmount: String(rule?.minAmount ?? 10000),
    currency: rule?.currency ?? "",
    approvalsRequired: String(rule?.approvalsRequired ?? 2),
    approverRoles: rule?.approverRoles ?? [],
  });
  const { busy, error, run } = useAction();
  return (
    <Modal open onClose={onClose} title={rule ? "Edit approval rule" : "New approval rule"}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const body = { ...form, minAmount: Number(form.minAmount), approvalsRequired: Number(form.approvalsRequired), currency: form.currency.toUpperCase() };
            if (rule) await api(`/approval-rules/${rule._id}`, { method: "PATCH", body });
            else await api("/approval-rules", { body });
            onSaved();
          });
        }}
      >
        <Field label="Name">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required placeholder="e.g. Big expenses" autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Applies to">
            <Select value={form.entity} onChange={(e) => setForm({ ...form, entity: e.target.value as Rule["entity"] })} options={[{ value: "expense", label: "Expenses" }, { value: "invoice", label: "Invoices (before sending)" }]} />
          </Field>
          <Field label="Approvals needed">
            <Select value={form.approvalsRequired} onChange={(e) => setForm({ ...form, approvalsRequired: e.target.value })} options={["1", "2", "3", "4", "5"].map((n) => ({ value: n, label: `${n} approver${n === "1" ? "" : "s"}` }))} />
          </Field>
          <Field label="When amount is at least">
            <Input type="number" min="0" step="0.01" value={form.minAmount} onChange={(e) => setForm({ ...form, minAmount: e.target.value })} required />
          </Field>
          <Field label="Currency (optional)" hint="Empty = any currency">
            <Input value={form.currency} maxLength={3} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} placeholder="INR" />
          </Field>
        </div>
        <Field label="Who can approve (optional)" hint="Leave empty to allow anyone with budget or invoice rights">
          <div className="flex flex-wrap gap-1.5">
            {ROLES.map((r) => {
              const on = form.approverRoles.includes(r.code);
              return (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => setForm({ ...form, approverRoles: on ? form.approverRoles.filter((x) => x !== r.code) : [...form.approverRoles, r.code] })}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium ${on ? "border-accent bg-accent text-white" : "border-border text-muted hover:text-foreground"}`}
                >
                  {r.label}
                </button>
              );
            })}
          </div>
        </Field>
        <p className="rounded-xl bg-surface-2/60 px-3 py-2 text-xs text-muted">
          {form.entity === "expense" ? "Expenses" : "Invoices"} of {form.currency || "any currency"} {Number(form.minAmount || 0).toLocaleString()} or more will need <b>{form.approvalsRequired}</b> different approver{form.approvalsRequired === "1" ? "" : "s"}
          {form.approverRoles.length ? ` with the role ${form.approverRoles.map((c) => ROLES.find((r) => r.code === c)?.label ?? c).join(" or ")}` : ""}. The person who created it can never approve it.
        </p>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" disabled={busy}>
            {busy ? "Saving…" : "Save rule"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function ApprovalRules() {
  const { data, error, loading, reload } = useApi<Rule[]>("/approval-rules");
  const [editing, setEditing] = useState<Rule | "new" | null>(null);
  const action = useAction();

  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
          <ShieldCheck className="size-4.5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-semibold">Approval rules</h2>
              <p className="mt-0.5 text-xs text-muted">Require more approvers for large expenses, or approval before large invoices go out. The strictest matching rule applies.</p>
            </div>
            <Button variant="accent" onClick={() => setEditing("new")}>
              New rule
            </Button>
          </div>
          <ErrorText error={error ?? action.error} />
          <div className="mt-4">
            {loading && !data ? (
              <Spinner />
            ) : !data?.length ? (
              <Empty text="No rules yet. Without rules, an expense needs one approver and invoices need none." />
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border">
                {data.map((r) => (
                  <div key={r._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                    <span className="font-medium">{r.name}</span>
                    <Badge tone={r.entity === "expense" ? "blue" : "amber"}>{r.entity}</Badge>
                    <span className="text-xs text-muted">
                      ≥ {r.currency ? formatMoney(r.minAmount, r.currency) : r.minAmount.toLocaleString()} → {r.approvalsRequired} approver{r.approvalsRequired === 1 ? "" : "s"}
                      {r.approverRoles.length ? ` (${r.approverRoles.join(", ")})` : ""}
                    </span>
                    {!r.active && <Badge tone="gray">paused</Badge>}
                    <span className="ml-auto flex gap-1">
                      <Button size="sm" variant="ghost" disabled={action.busy} onClick={() => action.run(async () => { await api(`/approval-rules/${r._id}`, { method: "PATCH", body: { active: !r.active } }); await reload(); })}>
                        {r.active ? "Pause" : "Resume"}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" className="text-danger" disabled={action.busy} onClick={() => confirm(`Delete "${r.name}"?`) && action.run(async () => { await api(`/approval-rules/${r._id}`, { method: "DELETE" }); await reload(); })}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <p className="mt-3 text-[11px] text-muted">Rules apply to new expenses and invoices. Existing ones keep the requirement they were created with.</p>
        </div>
      </div>
      {editing && (
        <RuleModal
          rule={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </Card>
  );
}
