"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { api, money } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import type { ChangeRequest, Project } from "@/lib/types";
import { Badge, Button, Empty, ErrorText, Field, Input, Modal, Select, Spinner, Table, Td, Textarea, formatDate, formatMoney, toDateInput } from "@/components/ui";

type Task = { title: string; estimateHours?: number };
type CR = ChangeRequest & { proposedTasks?: Task[]; internalApprovedAt?: string; approvedAt?: string; appliedAt?: string; updatedAt?: string };

const STATUSES = ["raised", "impact_assessed", "internally_approved", "approved", "rejected_internal", "rejected_client", "withdrawn"];

const tone: Record<string, string> = {
  raised: "amber",
  impact_assessed: "blue",
  internally_approved: "blue",
  approved: "green",
  rejected_internal: "red",
  rejected_client: "red",
  withdrawn: "gray",
};

export function ChangeRequestsTab({ project }: { project: Project }) {
  const [status, setStatus] = useState("");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, error, loading, reload } = useApi<CR[]>(`/projects/${project._id}/change-requests`, { status });
  const currency = project.serviceDetails?.currency ?? "INR";
  const open = data?.find((c) => c._id === openId) ?? null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-56">
          <Select value={status} onChange={(e) => setStatus(e.target.value)} options={STATUSES} placeholder="All statuses" />
        </div>
        <Button onClick={() => setCreating(true)}>New change request</Button>
      </div>
      <ErrorText error={error} />
      {loading && !data ? (
        <Spinner />
      ) : (
        <Table head={["Number", "Title", "Status", "Hours impact", "Estimated cost", "New end date", "Raised"]} empty={!data?.length}>
          {data?.map((cr) => (
            <tr key={cr._id} className="cursor-pointer hover:bg-surface-2/50" onClick={() => setOpenId(cr._id)}>
              <Td className="font-medium whitespace-nowrap">{cr.number}</Td>
              <Td>{cr.title}</Td>
              <Td>
                <Badge tone={tone[cr.status]}>{cr.status}</Badge>
              </Td>
              <Td className="tabular-nums">{cr.status === "raised" ? "—" : `${cr.hoursImpact ?? 0}h`}</Td>
              <Td className="tabular-nums">{formatMoney(money(cr.estimatedCost), currency)}</Td>
              <Td>{formatDate(cr.newEndDate)}</Td>
              <Td>{formatDate(cr.createdAt)}</Td>
            </tr>
          ))}
        </Table>
      )}
      {creating && (
        <CreateModal
          projectId={project._id}
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            reload();
          }}
        />
      )}
      {open && <DetailModal cr={open} currency={currency} onClose={() => setOpenId(null)} onChanged={reload} />}
    </div>
  );
}

function CreateModal({ projectId, onClose, onDone }: { projectId: string; onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const { busy, error, run } = useAction();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const ok = await run(() => api(`/projects/${projectId}/change-requests`, { body: { title, description: description || undefined } }));
    if (ok) onDone();
  }

  return (
    <Modal open onClose={onClose} title="New change request">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <Field label="Title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} autoFocus />
        </Field>
        <Field label="Description">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={5} />
        </Field>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !title.trim()}>{busy ? "Saving…" : "Raise request"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-0.5">{children}</div>
    </div>
  );
}

function DetailModal({ cr, currency, onClose, onChanged }: { cr: CR; currency: string; onClose: () => void; onChanged: () => void }) {
  const { me } = useAuth();
  const isExternal = !!me?.user.isExternal;
  const [mode, setMode] = useState<"view" | "assess" | "internal" | "client">("view");
  const { busy, error, run } = useAction();

  async function withdraw() {
    if (!confirm("Withdraw this change request?")) return;
    const ok = await run(() => api(`/change-requests/${cr._id}/withdraw`, { method: "POST" }));
    if (ok) onChanged();
  }

  function done() {
    setMode("view");
    onChanged();
  }

  const canAssess = !isExternal && ["raised", "impact_assessed"].includes(cr.status);
  const canInternal = !isExternal && cr.status === "impact_assessed";
  const canClient = isExternal && cr.status === "internally_approved";
  const canWithdraw = ["raised", "impact_assessed", "internally_approved"].includes(cr.status);

  return (
    <Modal open onClose={onClose} title={`${cr.number} · ${cr.title}`} wide>
      {mode === "assess" && <AssessForm cr={cr} onCancel={() => setMode("view")} onDone={done} />}
      {(mode === "internal" || mode === "client") && <DecisionForm cr={cr} kind={mode} onCancel={() => setMode("view")} onDone={done} />}
      {mode === "view" && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Detail label="Status">
              <Badge tone={tone[cr.status]}>{cr.status}</Badge>
            </Detail>
            <Detail label="Raised">{formatDate(cr.createdAt)}</Detail>
            <Detail label="New end date">{formatDate(cr.newEndDate)}</Detail>
            <Detail label="Hours impact">{cr.hoursImpact ?? 0}h</Detail>
            <Detail label="Estimated cost">{formatMoney(money(cr.estimatedCost), currency)}</Detail>
            {cr.approvedAt && <Detail label="Approved">{formatDate(cr.approvedAt)}</Detail>}
          </div>
          {cr.description && (
            <Detail label="Description">
              <p className="whitespace-pre-wrap">{cr.description}</p>
            </Detail>
          )}
          {cr.scopeImpact && (
            <Detail label="Scope impact">
              <p className="whitespace-pre-wrap">{cr.scopeImpact}</p>
            </Detail>
          )}
          {cr.rejectionReason && (
            <Detail label="Rejection reason">
              <p className="whitespace-pre-wrap text-danger">{cr.rejectionReason}</p>
            </Detail>
          )}
          {!!cr.proposedTasks?.length && (
            <Detail label="Proposed tasks">
              <ul className="mt-1 divide-y rounded-md border">
                {cr.proposedTasks.map((t, i) => (
                  <li key={i} className="flex justify-between gap-3 px-3 py-2">
                    <span>{t.title}</span>
                    <span className="text-muted tabular-nums">{t.estimateHours !== undefined ? `${t.estimateHours}h` : "—"}</span>
                  </li>
                ))}
              </ul>
            </Detail>
          )}
          <ErrorText error={error} />
          <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
            {canWithdraw && (
              <Button variant="secondary" onClick={withdraw} disabled={busy}>
                Withdraw
              </Button>
            )}
            {canAssess && (
              <Button variant="secondary" onClick={() => setMode("assess")} disabled={busy}>
                {cr.status === "raised" ? "Assess impact" : "Re-assess"}
              </Button>
            )}
            {canInternal && (
              <Button onClick={() => setMode("internal")} disabled={busy}>
                Internal decision
              </Button>
            )}
            {canClient && (
              <Button onClick={() => setMode("client")} disabled={busy}>
                Client decision
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

function AssessForm({ cr, onCancel, onDone }: { cr: CR; onCancel: () => void; onDone: () => void }) {
  const [scopeImpact, setScopeImpact] = useState(cr.scopeImpact ?? "");
  const [hoursImpact, setHoursImpact] = useState(String(cr.hoursImpact ?? 0));
  const [estimatedCost, setEstimatedCost] = useState(cr.estimatedCost ? String(money(cr.estimatedCost)) : "");
  const [newEndDate, setNewEndDate] = useState(toDateInput(cr.newEndDate));
  const [tasks, setTasks] = useState<{ title: string; estimateHours: string }[]>(
    (cr.proposedTasks ?? []).map((t) => ({ title: t.title, estimateHours: t.estimateHours !== undefined ? String(t.estimateHours) : "" })),
  );
  const { busy, error, run } = useAction();

  function updateTask(index: number, patch: Partial<{ title: string; estimateHours: string }>) {
    setTasks((list) => list.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const body = {
      scopeImpact,
      hoursImpact: Number(hoursImpact),
      estimatedCost,
      newEndDate: newEndDate || undefined,
      proposedTasks: tasks
        .filter((t) => t.title.trim())
        .map((t) => ({ title: t.title.trim(), estimateHours: t.estimateHours === "" ? undefined : Number(t.estimateHours) })),
    };
    const ok = await run(() => api(`/change-requests/${cr._id}/assess`, { body }));
    if (ok) onDone();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Scope impact">
        <Textarea value={scopeImpact} onChange={(e) => setScopeImpact(e.target.value)} rows={4} required />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Hours impact">
          <Input type="number" step="0.5" value={hoursImpact} onChange={(e) => setHoursImpact(e.target.value)} required />
        </Field>
        <Field label="Estimated cost">
          <Input inputMode="decimal" value={estimatedCost} onChange={(e) => setEstimatedCost(e.target.value)} placeholder="0.00" required />
        </Field>
        <Field label="New end date">
          <Input type="date" value={newEndDate} onChange={(e) => setNewEndDate(e.target.value)} />
        </Field>
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-muted">Proposed tasks</span>
          <Button type="button" size="sm" variant="secondary" onClick={() => setTasks((list) => [...list, { title: "", estimateHours: "" }])}>
            Add task
          </Button>
        </div>
        {tasks.length === 0 && <div className="text-xs text-muted">No tasks proposed.</div>}
        {tasks.map((t, i) => (
          <div key={i} className="flex gap-2">
            <Input value={t.title} onChange={(e) => updateTask(i, { title: e.target.value })} placeholder="Task title" maxLength={200} />
            <Input
              type="number"
              min={0}
              step="0.5"
              value={t.estimateHours}
              onChange={(e) => updateTask(i, { estimateHours: e.target.value })}
              placeholder="Hours"
              className="w-28"
            />
            <Button type="button" variant="ghost" onClick={() => setTasks((list) => list.filter((_, j) => j !== i))}>
              <X className="size-4" />
            </Button>
          </div>
        ))}
      </div>
      <ErrorText error={error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Back
        </Button>
        <Button disabled={busy}>{busy ? "Saving…" : "Save assessment"}</Button>
      </div>
    </form>
  );
}

function DecisionForm({ cr, kind, onCancel, onDone }: { cr: CR; kind: "internal" | "client"; onCancel: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const { busy, error, setError, run } = useAction();

  async function decide(decision: "approved" | "rejected") {
    if (decision === "rejected" && !reason.trim()) {
      setError("A reason is required to reject");
      return;
    }
    const path = kind === "internal" ? "internal-decision" : "client-decision";
    const ok = await run(() => api(`/change-requests/${cr._id}/${path}`, { body: { decision, reason: reason.trim() || undefined } }));
    if (ok) onDone();
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted">
        {kind === "internal" ? "Record the internal decision for this change request." : "Approving applies the hours, cost and end date to the project."}
      </p>
      <Field label="Reason" hint="Required when rejecting">
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} />
      </Field>
      <ErrorText error={error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Back
        </Button>
        <Button variant="danger" disabled={busy} onClick={() => decide("rejected")}>
          Reject
        </Button>
        <Button disabled={busy} onClick={() => decide("approved")}>
          Approve
        </Button>
      </div>
    </div>
  );
}
