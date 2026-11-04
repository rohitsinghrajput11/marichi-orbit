"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Fragment, useState } from "react";
import { Badge, Button, ErrorText, Field, Input, Modal, Select, Spinner, Table, Td, Textarea, cn, formatDate, formatMoney, labelize, toDateInput } from "@/components/ui";
import { api, money, type Paged } from "@/lib/api";
import { refName, type Binding, type Milestone, type Project, type WorkItem } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";
import { ProgressBar } from "./overview-tab";

const BILLING_TONE: Record<string, string> = { not_ready: "gray", ready_for_invoice: "amber", invoiced: "green" };
const DONE = ["done", "accepted"];

type Member = { _id: string; name: string };

function useMembers(projectId: string) {
  const { data } = useApi<Binding[]>(`/projects/${projectId}/members`);
  const members = new Map<string, Member>();
  for (const b of data ?? []) {
    if (b.userId && typeof b.userId === "object" && !b.userId.isExternal) members.set(b.userId._id, { _id: b.userId._id, name: b.userId.name ?? b.userId.email ?? "—" });
  }
  return [...members.values()];
}

function ordered(milestones: Milestone[], service: boolean) {
  if (!service) return milestones.map((m) => ({ milestone: m, depth: 0 }));
  const phases = milestones.filter((m) => m.kind === "phase");
  const phaseIds = new Set(phases.map((p) => p._id));
  const rows: { milestone: Milestone; depth: number }[] = [];
  for (const phase of phases) {
    rows.push({ milestone: phase, depth: 0 });
    for (const m of milestones.filter((x) => x.kind !== "phase" && x.phaseId === phase._id)) rows.push({ milestone: m, depth: 1 });
  }
  for (const m of milestones.filter((x) => x.kind !== "phase" && (!x.phaseId || !phaseIds.has(x.phaseId)))) rows.push({ milestone: m, depth: 0 });
  return rows;
}

export function MilestonesTab({ project }: { project: Project }) {
  const service = project.type === "service";
  const { data, error, loading, reload } = useApi<Milestone[]>(`/projects/${project._id}/milestones`);
  const members = useMembers(project._id);
  const [editing, setEditing] = useState<Milestone | "new" | null>(null);
  const [expanded, setExpanded] = useState<string[]>([]);
  const action = useAction();
  const currency = project.serviceDetails?.currency ?? "USD";
  const ownerName = (id?: string) => members.find((m) => m._id === id)?.name ?? (id ? "Member" : "—");
  const toggle = (id: string) => setExpanded(expanded.includes(id) ? expanded.filter((e) => e !== id) : [...expanded, id]);

  const remove = (m: Milestone) => {
    if (!confirm(`Delete ${m.kind} "${m.name}"?`)) return;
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

  const head = [service ? "Phase / milestone" : "Milestone", "Owner", "Status", "Completion", "Items", "Due", ...(service ? ["Billing"] : []), ""];
  const rows = ordered(data ?? [], service);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-medium">{service ? "Phases & milestones" : "Milestones"}</h2>
          <p className="text-xs text-muted">Click a row to see its linked {service ? "deliverables and tasks" : "work items"}</p>
        </div>
        <Button onClick={() => setEditing("new")}>{service ? "New phase / milestone" : "New milestone"}</Button>
      </div>
      <ErrorText error={action.error ?? error} />
      {loading && !data ? (
        <Spinner />
      ) : (
        <Table head={head} empty={data?.length === 0}>
          {rows.map(({ milestone: m, depth }) => (
            <Fragment key={m._id}>
              <tr className={cn("cursor-pointer hover:bg-surface-2/50", m.kind === "phase" && service && "bg-surface-2/40")} onClick={() => toggle(m._id)}>
                <Td>
                  <div className={cn("flex items-center gap-2 font-medium", depth > 0 && "pl-6")}>
                    <span className="flex w-4 text-muted">{expanded.includes(m._id) ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</span>
                    {m.kind === "phase" && <Badge tone="blue">phase</Badge>}
                    {m.name}
                  </div>
                  {m.description && <div className={cn("line-clamp-1 text-xs text-muted", depth > 0 ? "pl-11" : "pl-5")}>{m.description}</div>}
                </Td>
                <Td className="whitespace-nowrap text-muted">{ownerName(m.ownerId)}</Td>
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
                  <div className="flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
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
              {expanded.includes(m._id) && (
                <tr>
                  <td colSpan={head.length} className="bg-surface-2/30 px-4 py-3">
                    <LinkedItems project={project} milestone={m} />
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </Table>
      )}
      {editing && (
        <MilestoneModal
          project={project}
          milestone={editing === "new" ? null : editing}
          phases={(data ?? []).filter((m) => m.kind === "phase")}
          members={members}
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

function LinkedItems({ project, milestone }: { project: Project; milestone: Milestone }) {
  const { data, error, loading } = useApi<Paged<WorkItem>>(`/projects/${project._id}/work-items`, { milestoneId: milestone._id, limit: 100, sort: "key" });
  if (loading && !data) return <div className="text-muted">Loading…</div>;
  if (error) return <ErrorText error={error} />;
  const items = (data?.items ?? []).filter((i) => i.status !== "cancelled");
  if (items.length === 0) return <div className="text-muted">No work items linked to this {milestone.kind}.</div>;
  const done = items.filter((i) => DONE.includes(i.status)).length;
  const percent = Math.round((done / items.length) * 100);
  const groups = project.type === "service" ? [{ label: "Deliverables", items: items.filter((i) => i.type === "deliverable") }, { label: "Tasks & other items", items: items.filter((i) => i.type !== "deliverable") }] : [{ label: "", items }];

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <ProgressBar percent={percent} className="max-w-xs" />
        <span className="text-xs text-muted tabular-nums">
          {done} of {items.length} done · {percent}%{data && data.total > data.items.length ? ` · showing first ${data.items.length}` : ""}
        </span>
      </div>
      {groups
        .filter((g) => g.items.length > 0)
        .map((g) => (
          <div key={g.label}>
            {g.label && <div className="mb-1 text-xs font-medium text-muted">{g.label}</div>}
            <div className="divide-y rounded-md border bg-surface">
              {g.items.map((item) => (
                <div key={item._id} className="flex items-center gap-3 px-3 py-1.5">
                  <span className="font-mono text-xs text-muted">{item.key}</span>
                  <Link href={`/work-items/${item._id}`} className="flex-1 truncate hover:text-accent">
                    {item.title}
                  </Link>
                  <span className="text-xs text-muted">{labelize(item.type)}</span>
                  <span className="w-28 truncate text-xs text-muted">{refName(item.assigneeId)}</span>
                  <Badge>{item.status}</Badge>
                </div>
              ))}
            </div>
          </div>
        ))}
    </div>
  );
}

function MilestoneModal({ project, milestone, phases, members, onClose, onSaved }: { project: Project; milestone: Milestone | null; phases: Milestone[]; members: Member[]; onClose: () => void; onSaved: () => void }) {
  const service = project.type === "service";
  const { busy, error, run } = useAction();
  const [form, setForm] = useState({
    name: milestone?.name ?? "",
    description: milestone?.description ?? "",
    kind: milestone?.kind ?? "milestone",
    phaseId: milestone?.phaseId ?? "",
    ownerId: milestone?.ownerId ?? "",
    startDate: toDateInput(milestone?.startDate),
    dueDate: toDateInput(milestone?.dueDate),
    status: milestone?.status ?? "pending",
    isBillingMilestone: !!milestone?.isBillingMilestone,
    billingAmount: milestone?.billingAmount !== undefined && milestone?.billingAmount !== null ? String(money(milestone.billingAmount)) : "",
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const phaseOptions = phases.filter((p) => p._id !== milestone?._id).map((p) => ({ value: p._id, label: p.name }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const body: Record<string, unknown> = {
        name: form.name,
        description: form.description || undefined,
        kind: form.kind,
        startDate: form.startDate || undefined,
        dueDate: form.dueDate || undefined,
        ownerId: form.ownerId || undefined,
        phaseId: form.kind === "milestone" && form.phaseId ? form.phaseId : undefined,
      };
      if (service) {
        if (form.isBillingMilestone !== !!milestone?.isBillingMilestone) body.isBillingMilestone = form.isBillingMilestone;
        const initialAmount = milestone?.billingAmount !== undefined && milestone?.billingAmount !== null ? String(money(milestone.billingAmount)) : "";
        if (form.isBillingMilestone && form.billingAmount && form.billingAmount !== initialAmount) body.billingAmount = form.billingAmount;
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
    <Modal open onClose={onClose} title={milestone ? `Edit ${milestone.kind}` : service ? "New phase / milestone" : "New milestone"}>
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
          <Field label="Owner">
            <Select value={form.ownerId} onChange={set("ownerId")} options={members.map((m) => ({ value: m._id, label: m.name }))} placeholder="Unassigned" />
          </Field>
          {form.kind === "milestone" && phaseOptions.length > 0 ? (
            <Field label="Phase">
              <Select value={form.phaseId} onChange={set("phaseId")} options={phaseOptions} placeholder="No phase" />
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
