"use client";

import { Download, FileSignature, Plus, Send, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, Textarea, formatDate, formatMoney, localToday } from "@/components/ui";
import { api, download, money } from "@/lib/api";
import { BILLING_MODELS, type Client, type Workspace } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";

type Line = { description: string; quantity: number; rate: string; amount?: string; milestone?: boolean };
type Proposal = {
  _id: string;
  number: string;
  title: string;
  summary?: string;
  clientId?: { _id: string; name: string } | string;
  prospect?: { name?: string; company?: string; email?: string };
  workspaceId: string;
  billingModel: string;
  currency: string;
  lines: Line[];
  subtotal: string;
  taxPercent: number;
  total: string;
  startDate?: string;
  endDate?: string;
  validUntil?: string;
  terms?: string;
  contractText?: string;
  requireSignature?: boolean;
  signature?: { name: string; email: string; title?: string; signedAt: string; ip?: string };
  status: "draft" | "sent" | "accepted" | "declined" | "expired";
  viewedAt?: string;
  acceptedByName?: string;
  declineReason?: string;
  projectId?: { _id: string; code: string; name: string };
  createdBy?: { name: string };
  createdAt: string;
};

const TONE: Record<string, string> = { draft: "gray", sent: "blue", accepted: "green", declined: "red", expired: "amber" };
const idOf = (v: Proposal["clientId"]) => (typeof v === "string" ? v : v?._id ?? "");

function Editor({ proposal, onClose, onSaved }: { proposal?: Proposal; onClose: () => void; onSaved: () => void }) {
  const clients = useApi<Client[]>("/clients", { status: "active" });
  const workspaces = useApi<Workspace[]>("/workspaces");
  const [mode, setMode] = useState(proposal && !idOf(proposal.clientId) ? "prospect" : "client");
  const [form, setForm] = useState(() => ({
    title: proposal?.title ?? "",
    summary: proposal?.summary ?? "",
    clientId: idOf(proposal?.clientId),
    prospectName: proposal?.prospect?.name ?? "",
    prospectCompany: proposal?.prospect?.company ?? "",
    prospectEmail: proposal?.prospect?.email ?? "",
    workspaceId: proposal?.workspaceId ?? "",
    billingModel: proposal?.billingModel ?? "fixed_price",
    currency: proposal?.currency ?? "INR",
    taxPercent: String(proposal?.taxPercent ?? 18),
    startDate: proposal?.startDate?.slice(0, 10) ?? "",
    endDate: proposal?.endDate?.slice(0, 10) ?? "",
    validUntil: proposal?.validUntil?.slice(0, 10) ?? new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    terms: proposal?.terms ?? "",
    contractText: proposal?.contractText ?? "",
    requireSignature: proposal?.requireSignature !== false,
  }));
  const [lines, setLines] = useState<Line[]>(proposal?.lines.map((l) => ({ description: l.description, quantity: l.quantity, rate: l.rate, milestone: l.milestone })) ?? [{ description: "", quantity: 1, rate: "", milestone: false }]);
  const { busy, error, run } = useAction();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const subtotal = lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.rate || 0), 0);
  const total = subtotal * (1 + Number(form.taxPercent || 0) / 100);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const body = {
        title: form.title,
        summary: form.summary || undefined,
        clientId: mode === "client" ? form.clientId : "",
        prospect: mode === "prospect" ? { name: form.prospectName, company: form.prospectCompany || undefined, email: form.prospectEmail || undefined } : undefined,
        workspaceId: form.workspaceId,
        billingModel: form.billingModel,
        currency: form.currency.toUpperCase(),
        taxPercent: Number(form.taxPercent || 0),
        startDate: form.startDate || undefined,
        endDate: form.endDate || undefined,
        validUntil: form.validUntil || undefined,
        terms: form.terms || undefined,
        contractText: form.contractText || undefined,
        requireSignature: form.requireSignature,
        lines: lines.filter((l) => l.description.trim()).map((l) => ({ description: l.description.trim(), quantity: Number(l.quantity), rate: String(l.rate), milestone: !!l.milestone })),
      };
      if (proposal) await api(`/proposals/${proposal._id}`, { method: "PATCH", body });
      else await api("/proposals", { body });
      onSaved();
    });
  };

  return (
    <Modal open onClose={onClose} title={proposal ? `Edit ${proposal.number}` : "New proposal"} wide>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Title">
          <Input value={form.title} onChange={set("title")} required autoFocus placeholder="e.g. Website redesign" />
        </Field>
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-surface-2 p-1">
          {[
            { v: "client", l: "Existing client" },
            { v: "prospect", l: "New prospect" },
          ].map((o) => (
            <button key={o.v} type="button" onClick={() => setMode(o.v)} className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold ${mode === o.v ? "bg-surface text-foreground shadow-xs" : "text-muted"}`}>
              {o.l}
            </button>
          ))}
        </div>
        {mode === "client" ? (
          <Field label="Client">
            <Select value={form.clientId} onChange={set("clientId")} required placeholder="Select client" options={(clients.data ?? []).map((c) => ({ value: c._id, label: c.name }))} />
          </Field>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Contact name">
              <Input value={form.prospectName} onChange={set("prospectName")} required />
            </Field>
            <Field label="Company">
              <Input value={form.prospectCompany} onChange={set("prospectCompany")} />
            </Field>
            <Field label="Email" hint="Becomes their portal login if they accept">
              <Input type="email" value={form.prospectEmail} onChange={set("prospectEmail")} />
            </Field>
          </div>
        )}
        <Field label="Summary (optional)">
          <Textarea rows={3} value={form.summary} onChange={set("summary")} placeholder="What you'll deliver and why…" />
        </Field>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-muted">Price lines (tick “milestone” to make a billing milestone when accepted)</span>
            <Button type="button" size="sm" variant="secondary" onClick={() => setLines([...lines, { description: "", quantity: 1, rate: "", milestone: false }])}>
              Add line
            </Button>
          </div>
          <div className="space-y-2">
            {lines.map((l, i) => (
              <div key={i} className="grid grid-cols-[1fr_70px_110px_auto_auto] items-center gap-2">
                <Input placeholder="Description" value={l.description} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
                <Input type="number" min="0.01" step="0.01" value={l.quantity} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: Number(e.target.value) } : x)))} />
                <Input type="number" min="0" step="0.01" placeholder="Rate" value={l.rate} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, rate: e.target.value } : x)))} />
                <label className="flex items-center gap-1 text-xs">
                  <input type="checkbox" checked={!!l.milestone} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, milestone: e.target.checked } : x)))} /> milestone
                </label>
                <Button type="button" size="sm" variant="ghost" className="text-danger" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, j) => j !== i))}>
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            ))}
          </div>
          <div className="mt-2 text-right text-sm">
            Subtotal {formatMoney(subtotal, form.currency)} · <b>Total {formatMoney(total, form.currency)}</b> incl. {form.taxPercent || 0}% tax
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Workspace for the project">
            <Select value={form.workspaceId} onChange={set("workspaceId")} required placeholder="Select" options={(workspaces.data ?? []).filter((w) => w.status === "active").map((w) => ({ value: w._id, label: w.name }))} />
          </Field>
          <Field label="Billing model">
            <Select value={form.billingModel} onChange={set("billingModel")} options={BILLING_MODELS} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Currency">
              <Input value={form.currency} maxLength={3} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} />
            </Field>
            <Field label="Tax %">
              <Input type="number" min="0" max="100" step="0.01" value={form.taxPercent} onChange={set("taxPercent")} />
            </Field>
          </div>
          <Field label="Project start">
            <Input type="date" value={form.startDate} onChange={set("startDate")} />
          </Field>
          <Field label="Project end">
            <Input type="date" min={form.startDate} value={form.endDate} onChange={set("endDate")} />
          </Field>
          <Field label="Valid until">
            <Input type="date" min={localToday()} value={form.validUntil} onChange={set("validUntil")} />
          </Field>
        </div>
        <Field label="Terms (optional)">
          <Textarea rows={2} value={form.terms} onChange={set("terms")} placeholder="Payment terms, assumptions, exclusions…" />
        </Field>
        <Field label="Contract / statement of work (optional)" hint="Shown to the client before they sign and included in the signed PDF">
          <Textarea rows={6} value={form.contractText} onChange={set("contractText")} placeholder={"1. Scope of work…\n2. Deliverables and acceptance…\n3. Payment terms…\n4. Confidentiality…"} />
        </Field>
        <label className="flex cursor-pointer items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={form.requireSignature} onChange={(e) => setForm({ ...form, requireSignature: e.target.checked })} />
          <span>
            Require an e-signature
            <span className="block text-xs text-muted">The client types their name, email and agrees to sign. We record the time, IP address and a fingerprint of the exact document, and email both sides a signed PDF.</span>
          </span>
        </label>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" disabled={busy}>
            {busy ? "Saving…" : "Save draft"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function ProposalsPage() {
  const [status, setStatus] = useState("");
  const { data, error, loading, reload } = useApi<Proposal[]>("/proposals", { status });
  const [editing, setEditing] = useState<Proposal | "new" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const action = useAction();

  const send = (p: Proposal) => {
    const to = prompt(`Send ${p.number} to (leave empty for ${p.prospect?.email || "the client's email"}):`, "");
    if (to === null) return;
    action.run(async () => {
      const res = await api<{ sentTo: string; link: string }>(`/proposals/${p._id}/send`, { body: to ? { to } : {} });
      setNotice(`Sent to ${res.sentTo}. Client link: ${res.link}`);
      await reload();
    });
  };

  const rows = data ?? [];
  const won = rows.filter((p) => p.status === "accepted");
  const open = rows.filter((p) => p.status === "sent");

  return (
    <div className="space-y-4">
      <PageHeader
        title="Proposals"
        description="Send quotes to clients and prospects. When they accept online, the client and a service project are created for you."
        actions={
          <>
            <Select value={status} onChange={(e) => setStatus(e.target.value)} options={["draft", "sent", "accepted", "declined", "expired"]} placeholder="All proposals" className="w-40" />
            <Button variant="accent" onClick={() => setEditing("new")}>
              <Plus className="size-4" /> New proposal
            </Button>
          </>
        }
      />
      {rows.length > 0 && (
        <p className="text-xs text-muted">
          {open.length} waiting for an answer ({formatMoney(open.reduce((s, p) => s + (money(p.total) ?? 0), 0), open[0]?.currency ?? "INR")}) · {won.length} won ({formatMoney(won.reduce((s, p) => s + (money(p.total) ?? 0), 0), won[0]?.currency ?? "INR")})
        </p>
      )}
      <ErrorText error={error ?? action.error} />
      {notice && <div className="break-all rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-xs font-medium">{notice}</div>}
      {loading && !data ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <Card>
          <Empty text="No proposals yet." />
        </Card>
      ) : (
        <Table head={["Number", "Title", "For", "Total", "Valid until", "Status", ""]}>
          {rows.map((p) => (
            <tr key={p._id}>
              <Td className="font-mono text-xs">{p.number}</Td>
              <Td>
                <div className="font-medium">{p.title}</div>
                {p.projectId && (
                  <Link href={`/projects/${p.projectId._id}`} className="text-xs text-accent hover:underline">
                    → {p.projectId.code} {p.projectId.name}
                  </Link>
                )}
                {p.status === "sent" && <div className="text-xs text-muted">{p.viewedAt ? `Opened ${formatDate(p.viewedAt)}` : "Not opened yet"}</div>}
                {p.status === "declined" && p.declineReason && <div className="text-xs text-danger">“{p.declineReason}”</div>}
              </Td>
              <Td className="text-sm">{typeof p.clientId === "object" && p.clientId ? p.clientId.name : p.prospect?.company || p.prospect?.name}</Td>
              <Td className="tabular-nums font-medium">{formatMoney(money(p.total), p.currency)}</Td>
              <Td className="whitespace-nowrap text-xs">{formatDate(p.validUntil)}</Td>
              <Td>
                <Badge tone={TONE[p.status]}>{p.status}</Badge>
                {p.signature ? (
                  <div className="mt-0.5 text-[11px] text-muted" title={`${p.signature.email}${p.signature.ip ? ` · IP ${p.signature.ip}` : ""}`}>
                    ✍️ signed by {p.signature.name}
                  </div>
                ) : (
                  p.acceptedByName && <div className="mt-0.5 text-[11px] text-muted">by {p.acceptedByName}</div>
                )}
              </Td>
              <Td>
                <div className="flex justify-end gap-1">
                  <Button size="sm" variant="ghost" title="Download PDF" onClick={() => action.run(() => download(`/proposals/${p._id}/pdf`, `${p.number}.pdf`))}>
                    <Download className="size-3.5" />
                  </Button>
                  {p.signature && (
                    <Button size="sm" variant="secondary" title="Signed copy with certificate" onClick={() => action.run(() => download(`/proposals/${p._id}/signed-pdf`, `${p.number}-signed.pdf`))}>
                      <FileSignature className="size-3.5" /> Signed PDF
                    </Button>
                  )}
                  {["draft", "sent", "expired"].includes(p.status) && (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(p)}>
                        Edit
                      </Button>
                      <Button size="sm" variant="secondary" disabled={action.busy} onClick={() => send(p)}>
                        <Send className="size-3.5" /> {p.status === "draft" ? "Send" : "Resend"}
                      </Button>
                    </>
                  )}
                  {p.status === "accepted" && !p.projectId && (
                    <Button size="sm" variant="accent" disabled={action.busy} onClick={() => action.run(async () => { await api(`/proposals/${p._id}/convert`, { method: "POST" }); await reload(); })}>
                      <FileSignature className="size-3.5" /> Create project
                    </Button>
                  )}
                  {p.status !== "accepted" && (
                    <Button size="sm" variant="ghost" className="text-danger" disabled={action.busy} onClick={() => confirm(`Delete ${p.number}?`) && action.run(async () => { await api(`/proposals/${p._id}`, { method: "DELETE" }); await reload(); })}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {editing && (
        <Editor
          proposal={editing === "new" ? undefined : editing}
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
