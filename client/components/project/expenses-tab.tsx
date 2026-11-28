"use client";

import { Paperclip, Plus } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, Select, Spinner, Stat, Table, Td, formatDate, formatMoney, labelize, localToday } from "@/components/ui";
import { api, download, money } from "@/lib/api";
import type { Project } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";

type Expense = {
  _id: string;
  date: string;
  category: string;
  description: string;
  amount: string;
  currency: string;
  billable: boolean;
  status: "pending" | "approved" | "rejected";
  reason?: string;
  invoiceId?: string;
  mine: boolean;
  approvedByMe?: boolean;
  approval?: { count: number; required: number; remaining: number; complete: boolean };
  approvalRule?: string;
  submittedBy?: { name: string };
  receiptAttachmentId?: { _id: string; fileName: string };
};

type List = { canApprove: boolean; totals: { approved: number; billable: number; pending: number; invoiced: number }; items: Expense[] };

const CATEGORIES = ["travel", "software", "hardware", "subcontractor", "meals", "other"];
const TONE: Record<string, string> = { pending: "amber", approved: "green", rejected: "red" };

function ExpenseModal({ project, expense, onClose, onDone }: { project: Project; expense?: Expense; onClose: () => void; onDone: () => void }) {
  const service = project.type === "service";
  const [form, setForm] = useState({
    date: expense?.date.slice(0, 10) ?? localToday(),
    category: expense?.category ?? "travel",
    description: expense?.description ?? "",
    amount: expense?.amount ?? "",
    billable: expense?.billable ?? service,
  });
  const [file, setFile] = useState<File | null>(null);
  const { busy, error, run } = useAction();

  return (
    <Modal open onClose={onClose} title={expense ? "Edit expense" : "Add expense"}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            let receiptAttachmentId: string | undefined;
            if (file) {
              const fd = new FormData();
              fd.append("file", file);
              fd.append("projectId", project._id);
              fd.append("visibility", "internal");
              receiptAttachmentId = (await api<{ _id: string }>("/attachments", { method: "POST", body: fd }))._id;
            }
            const body = { ...form, amount: String(form.amount), ...(receiptAttachmentId ? { receiptAttachmentId } : {}) };
            if (expense) await api(`/expenses/${expense._id}`, { method: "PATCH", body });
            else await api(`/projects/${project._id}/expenses`, { body });
            onDone();
          });
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
          </Field>
          <Field label="Category">
            <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} options={CATEGORIES.map((c) => ({ value: c, label: labelize(c) }))} />
          </Field>
        </div>
        <Field label="What was it for?">
          <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={300} required placeholder="e.g. Train to client office" />
        </Field>
        <div className="grid grid-cols-2 items-end gap-3">
          <Field label={`Amount (${project.serviceDetails?.currency ?? "INR"})`}>
            <Input type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
          </Field>
          {service && (
            <label className="flex cursor-pointer items-center gap-2 pb-2 text-sm">
              <input type="checkbox" checked={form.billable} onChange={(e) => setForm({ ...form, billable: e.target.checked })} /> Bill to client
            </label>
          )}
        </div>
        <Field label="Receipt (optional)">
          <Input type="file" accept="image/*,.pdf" className="pt-1.5" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </Field>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function ExpensesTab({ project }: { project: Project }) {
  const [status, setStatus] = useState("");
  const { data, error, loading, reload } = useApi<List>(`/projects/${project._id}/expenses`, { status });
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const action = useAction();
  const currency = project.serviceDetails?.currency ?? "INR";

  const decide = (e: Expense, decision: "approved" | "rejected") => {
    const reason = decision === "rejected" ? prompt("Why is this expense rejected?") : undefined;
    if (decision === "rejected" && !reason) return;
    action.run(async () => {
      await api(`/expenses/${e._id}/decision`, { body: { decision, reason } });
      await reload();
    });
  };

  return (
    <div className="space-y-4">
      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Approved" value={formatMoney(data.totals.approved, currency)} />
          <Stat label="Billable to client" value={formatMoney(data.totals.billable, currency)} sub={`${formatMoney(data.totals.invoiced, currency)} already invoiced`} />
          <Stat label="Waiting for approval" value={formatMoney(data.totals.pending, currency)} />
          <Stat label="Expenses" value={data.items.length} sub="approved ones add to project cost in Profitability" />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select value={status} onChange={(e) => setStatus(e.target.value)} options={["pending", "approved", "rejected"]} placeholder="All expenses" className="w-40" />
        <Button variant="accent" onClick={() => setEditing("new")}>
          <Plus className="size-4" /> Add expense
        </Button>
      </div>
      <ErrorText error={error ?? action.error} />
      {loading && !data ? (
        <Spinner />
      ) : !data?.items.length ? (
        <Card>
          <Empty text="No expenses yet. Add travel, software, subcontractors or anything else spent on this project." />
        </Card>
      ) : (
        <Table head={["Date", "Description", "Category", "By", "Amount", "Status", ""]}>
          {data.items.map((e) => (
            <tr key={e._id}>
              <Td className="whitespace-nowrap">{formatDate(e.date)}</Td>
              <Td>
                <div className="font-medium">{e.description}</div>
                <div className="flex flex-wrap gap-2 text-xs text-muted">
                  {e.billable && <span>billable</span>}
                  {e.invoiceId && <span>invoiced</span>}
                  {e.receiptAttachmentId && (
                    <button type="button" className="flex cursor-pointer items-center gap-1 hover:text-accent" onClick={() => action.run(() => download(`/attachments/${e.receiptAttachmentId!._id}/download`, e.receiptAttachmentId!.fileName))}>
                      <Paperclip className="size-3" /> {e.receiptAttachmentId.fileName}
                    </button>
                  )}
                  {e.status === "rejected" && e.reason && <span className="text-danger">“{e.reason}”</span>}
                </div>
              </Td>
              <Td className="text-xs text-muted">{labelize(e.category)}</Td>
              <Td className="text-xs">{e.submittedBy?.name}</Td>
              <Td className="tabular-nums font-medium">{formatMoney(money(e.amount), e.currency)}</Td>
              <Td>
                <Badge tone={TONE[e.status]}>{e.status}</Badge>
                {e.status === "pending" && e.approval && e.approval.required > 1 && (
                  <div className="mt-0.5 text-[11px] text-muted" title={e.approvalRule ? `Rule: ${e.approvalRule}` : undefined}>
                    {e.approval.count}/{e.approval.required} approvals
                  </div>
                )}
              </Td>
              <Td>
                <div className="flex justify-end gap-1">
                  {data.canApprove && e.status === "pending" && !e.mine && !e.approvedByMe && (
                    <>
                      <Button size="sm" variant="accent" disabled={action.busy} onClick={() => decide(e, "approved")}>
                        Approve
                      </Button>
                      <Button size="sm" variant="ghost" className="text-danger" disabled={action.busy} onClick={() => decide(e, "rejected")}>
                        Reject
                      </Button>
                    </>
                  )}
                  {!e.invoiceId && (data.canApprove || (e.mine && e.status === "pending")) && (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(e)}>
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" className="text-danger" disabled={action.busy} onClick={() => confirm("Delete this expense?") && action.run(async () => { await api(`/expenses/${e._id}`, { method: "DELETE" }); await reload(); })}>
                        Delete
                      </Button>
                    </>
                  )}
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {editing && (
        <ExpenseModal
          project={project}
          expense={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}
