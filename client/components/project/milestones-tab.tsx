"use client";

import { useState } from "react";
import { Badge, Button, ErrorText, Field, Input, Modal, Select, Spinner, Table, Td, Textarea, formatDate, formatMoney, toDateInput } from "@/components/ui";
import { api, money } from "@/lib/api";
import type { Milestone, Project } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";
import { ProgressBar } from "./overview-tab";

const BILLING_TONE: Record<string, string> = { not_ready: "gray", ready_for_invoice: "amber", invoiced: "green" };

export function MilestonesTab({ project }: { project: Project }) {
  const service = project.type === "service";
  const { data, error, loading, reload } = useApi<Milestone[]>(`/projects/${project._id}/milestones`);
  const [editing, setEditing] = useState<Milestone | "new" | null>(null);
  const action = useAction();
  const currency = project.serviceDetails?.currency ?? "USD";

  const remove = (m: Milestone) => {
    if (!confirm(`Delete milestone "${m.name}"?`)) return;
    action.run(async () => {
      await api(`/milestones/${m._id}`, { method: "DELETE" });
      reload();
    });
  };

  const invoice = (m: Milestone) =>
    action.run(async () => {
      await api(`/milestones/${m._id}/mark-invoiced`, { method: "POST" });
      reload();
    });

  const head = ["Milestone", "Status", "Completion", "Items", "Due", ...(service ? ["Billing"] : []), ""];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Milestones</h2>
        <Button onClick={() => setEditing("new")}>New milestone</Button>
      </div>
      <ErrorText error={action.error ?? error} />
      {loading && !data ? (
        <Spinner />
      ) : (
        <Table head={head} empty={data?.length === 0}>
          {data?.map((m) => (
            <tr key={m._id}>
              <Td>
                <div className="font-medium">
                  {m.name} {m.kind === "phase" && <span className="text-xs font-normal text-muted">(phase)</span>}
                </div>
                {m.description && <div className="line-clamp-1 text-xs text-muted">{m.description}</div>}
              </Td>
              <Td>
                <Badge>{m.status}</Badge>
              </Td>
              <Td className="min-w-36">
                <div className="mb-1 text-xs tabular-nums">{m.completion ?? 0}%</div>
                <ProgressBar percent={m.completion ?? 0} />
              </Td>
              <Td className="tabular-nums">{m.itemCount ?? 0}</Td>
              <Td className="whitespace-nowrap">{formatDate(m.dueDate)}</Td>
              {service && (
                <Td className="whitespace-nowrap">
                  {m.isBillingMilestone ? (
                    <div className="flex flex-col items-start gap-1">
                      <span className="tabular-nums">{formatMoney(money(m.billingAmount), currency)}</span>
                      {m.billingStatus && <Badge tone={BILLING_TONE[m.billingStatus]}>{m.billingStatus}</Badge>}
                    </div>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </Td>
              )}
              <Td>
                <div className="flex justify-end gap-1.5">
                  {m.billingStatus === "ready_for_invoice" && (
                    <Button size="sm" onClick={() => invoice(m)} disabled={action.busy}>
                      Mark invoiced
                    </Button>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => setEditing(m)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="ghost" className="text-danger" onClick={() => remove(m)} disabled={action.busy}>
                    Delete
                  </Button>
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {editing && (
        <MilestoneModal
          project={project}
          milestone={editing === "new" ? null : editing}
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

function MilestoneModal({ project, milestone, onClose, onSaved }: { project: Project; milestone: Milestone | null; onClose: () => void; onSaved: () => void }) {
  const service = project.type === "service";
  const { busy, error, run } = useAction();
  const [form, setForm] = useState({
    name: milestone?.name ?? "",
    description: milestone?.description ?? "",
    kind: milestone?.kind ?? "milestone",
    startDate: toDateInput(milestone?.startDate),
    dueDate: toDateInput(milestone?.dueDate),
    status: milestone?.status ?? "pending",
    isBillingMilestone: !!milestone?.isBillingMilestone,
    billingAmount: milestone?.billingAmount !== undefined && milestone?.billingAmount !== null ? String(money(milestone.billingAmount)) : "",
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const body: Record<string, unknown> = {
        name: form.name,
        description: form.description || undefined,
        kind: form.kind,
        startDate: form.startDate || undefined,
        dueDate: form.dueDate || undefined,
      };
      if (service) {
        body.isBillingMilestone = form.isBillingMilestone;
        if (form.isBillingMilestone && form.billingAmount) body.billingAmount = form.billingAmount;
      }
      if (milestone) {
        body.status = form.status;
        await api(`/milestones/${milestone._id}`, { method: "PATCH", body });
      } else {
        await api(`/projects/${project._id}/milestones`, { body });
      }
      onSaved();
    });
  };

  return (
    <Modal open onClose={onClose} title={milestone ? "Edit milestone" : "New milestone"}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name">
          <Input value={form.name} onChange={set("name")} required autoFocus />
        </Field>
        <Field label="Description">
          <Textarea value={form.description} onChange={set("description")} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Kind">
            <Select value={form.kind} onChange={set("kind")} options={["milestone", "phase"]} />
          </Field>
          {milestone ? (
            <Field label="Status">
              <Select value={form.status} onChange={set("status")} options={["pending", "in_progress", "completed", "cancelled"]} />
            </Field>
          ) : (
            <div />
          )}
          <Field label="Start date">
            <Input type="date" value={form.startDate} onChange={set("startDate")} />
          </Field>
          <Field label="Due date">
            <Input type="date" value={form.dueDate} onChange={set("dueDate")} />
          </Field>
        </div>
        {service && (
          <div className="space-y-3 border-t pt-4">
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={form.isBillingMilestone} onChange={(e) => setForm({ ...form, isBillingMilestone: e.target.checked })} />
              <span>Billing milestone</span>
            </label>
            {form.isBillingMilestone && (
              <Field label={`Billing amount (${project.serviceDetails?.currency ?? "USD"})`}>
                <Input type="number" min="0" step="0.01" value={form.billingAmount} onChange={set("billingAmount")} />
              </Field>
            )}
          </div>
        )}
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
