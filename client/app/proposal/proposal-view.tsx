"use client";

import { CheckCircle2, Download, XCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, Card, ErrorText, Field, Input, Spinner, Textarea, formatDate, formatMoney } from "@/components/ui";
import { api, download, money } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";

type View = {
  from: { name?: string; address?: string; contact?: { name: string; email: string } };
  to: { name?: string };
  number: string;
  title: string;
  summary?: string;
  terms?: string;
  contractText?: string;
  requireSignature?: boolean;
  signature?: { name: string; title?: string; signedAt: string; valid: boolean };
  currency: string;
  lines: { description: string; quantity: number; rate: string; amount: string }[];
  subtotal: string;
  taxPercent: number;
  taxAmount: string;
  total: string;
  startDate?: string;
  endDate?: string;
  validUntil?: string;
  status: string;
  acceptedByName?: string;
  acceptedAt?: string;
};

export function ProposalView() {
  const token = useSearchParams().get("token") ?? "";
  const path = `/public/proposals/${encodeURIComponent(token)}`;
  const { data, error, loading, reload } = useApi<View>(token ? path : null);
  const [mode, setMode] = useState<"accept" | "decline" | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [agreed, setAgreed] = useState(false);
  const action = useAction();

  if (!token || error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <Card className="max-w-md p-8 text-center">
          <h1 className="text-lg font-semibold">Link not valid</h1>
          <p className="mt-2 text-sm text-muted">{error ?? "This proposal link is missing its token."} Ask the sender for a new link.</p>
        </Card>
      </div>
    );
  }
  if (loading || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const fmt = (v: string) => formatMoney(money(v), data.currency);
  const open = data.status === "sent";

  return (
    <div className="min-h-screen bg-background px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="relative overflow-hidden rounded-3xl bg-obsidian px-6 py-7 text-white sm:px-8">
          <div className="dot-grid-dark absolute inset-0 opacity-40" />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-white/60">Proposal {data.number} from {data.from.name}</div>
              <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{data.title}</h1>
              <p className="mt-1 text-sm text-white/70">Prepared for {data.to.name}</p>
            </div>
            <Button variant="secondary" size="sm" disabled={action.busy} onClick={() => action.run(() => download(`${path}/pdf`, `${data.number}.pdf`))}>
              <Download className="size-3.5" /> PDF
            </Button>
          </div>
        </div>

        {data.summary && (
          <Card className="p-5">
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{data.summary}</p>
            {(data.startDate || data.endDate) && (
              <p className="mt-3 text-xs text-muted">
                Timeline: {formatDate(data.startDate) || "to be agreed"} – {formatDate(data.endDate) || "to be agreed"}
              </p>
            )}
          </Card>
        )}

        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-surface-2/60 text-xs text-muted">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Item</th>
                <th className="px-4 py-2.5 text-right font-medium">Qty</th>
                <th className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">Rate</th>
                <th className="px-4 py-2.5 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.lines.map((l, i) => (
                <tr key={i}>
                  <td className="px-4 py-3">{l.description}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{l.quantity}</td>
                  <td className="hidden px-4 py-3 text-right tabular-nums sm:table-cell">{fmt(l.rate)}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-medium">{fmt(l.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="space-y-1 border-t border-border px-4 py-3 text-right text-sm">
            <div className="text-muted">Subtotal {fmt(data.subtotal)}</div>
            <div className="text-muted">
              Tax ({data.taxPercent}%) {fmt(data.taxAmount)}
            </div>
            <div className="text-lg font-bold">Total {fmt(data.total)}</div>
          </div>
        </Card>

        {data.terms && (
          <Card className="p-5">
            <div className="mb-1 text-xs font-semibold text-muted">Terms</div>
            <p className="whitespace-pre-wrap text-sm">{data.terms}</p>
          </Card>
        )}

        {data.contractText && (
          <Card className="p-5">
            <div className="mb-2 text-sm font-semibold">Contract / statement of work</div>
            <div className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-xl bg-surface-2/50 p-4 text-sm leading-relaxed">{data.contractText}</div>
          </Card>
        )}

        <Card className="p-5">
          {data.status === "accepted" && data.signature ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-300">
                <CheckCircle2 className="size-5" />
                <span className="font-semibold">Signed electronically</span>
              </div>
              <div className="rounded-xl border border-border p-4">
                <div className="font-serif text-3xl italic">{data.signature.name}</div>
                <div className="mt-1 border-t border-border pt-1.5 text-xs text-muted">
                  {data.signature.name}
                  {data.signature.title ? `, ${data.signature.title}` : ""} · {new Date(data.signature.signedAt).toLocaleString()}
                </div>
              </div>
              <p className={data.signature.valid ? "text-xs text-muted" : "text-xs font-semibold text-danger"}>
                {data.signature.valid ? "✓ Document unchanged since it was signed." : "Warning: this document was changed after it was signed."}
              </p>
              <Button variant="secondary" size="sm" disabled={action.busy} onClick={() => action.run(() => download(`${path}/signed-pdf`, `${data.number}-signed.pdf`))}>
                <Download className="size-3.5" /> Download signed copy
              </Button>
            </div>
          ) : data.status === "accepted" ? (
            <div className="flex items-center gap-3 text-emerald-600 dark:text-emerald-300">
              <CheckCircle2 className="size-6" />
              <div>
                <div className="font-semibold">Accepted{data.acceptedByName ? ` by ${data.acceptedByName}` : ""}</div>
                <div className="text-xs text-muted">{data.acceptedAt ? formatDate(data.acceptedAt) : ""} · The team will be in touch to kick off.</div>
              </div>
            </div>
          ) : data.status === "declined" ? (
            <div className="flex items-center gap-3 text-muted">
              <XCircle className="size-6" /> This proposal was declined.
            </div>
          ) : !open ? (
            <p className="text-sm text-muted">This proposal is {data.status}. Please ask {data.from.contact?.name ?? "the sender"} for an updated version.</p>
          ) : mode === "accept" ? (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                action.run(async () => {
                  await api(`${path}/accept`, { body: data.requireSignature ? { name, email, title: title || undefined, agree: true } : { name } });
                  await reload();
                });
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Your full name">
                  <Input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} autoFocus />
                </Field>
                {data.requireSignature && (
                  <Field label="Your email">
                    <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                  </Field>
                )}
                {data.requireSignature && (
                  <Field label="Job title (optional)">
                    <Input value={title} onChange={(e) => setTitle(e.target.value)} />
                  </Field>
                )}
              </div>
              {data.requireSignature && name.trim().length > 1 && (
                <div className="rounded-xl border border-dashed border-border p-4">
                  <div className="text-[11px] font-medium uppercase tracking-wide text-muted">Your signature</div>
                  <div className="mt-1 font-serif text-3xl italic">{name}</div>
                </div>
              )}
              <label className="flex cursor-pointer items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                <span>
                  I accept this proposal{data.contractText ? " and the contract above" : ""} for a total of {fmt(data.total)} on behalf of {data.to.name}.
                  {data.requireSignature && " I agree to sign electronically, and my typed name is my signature. The time, my IP address and a fingerprint of this document will be recorded."}
                </span>
              </label>
              <ErrorText error={action.error} />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setMode(null)}>
                  Back
                </Button>
                <Button variant="accent" disabled={action.busy || !agreed || name.trim().length < 2 || (!!data.requireSignature && !email)}>
                  {action.busy ? "Signing…" : data.requireSignature ? "Sign & accept" : "Accept proposal"}
                </Button>
              </div>
            </form>
          ) : mode === "decline" ? (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                action.run(async () => {
                  await api(`${path}/decline`, { body: { reason: reason || undefined } });
                  await reload();
                });
              }}
            >
              <Field label="Anything we should know? (optional)">
                <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
              </Field>
              <ErrorText error={action.error} />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setMode(null)}>
                  Back
                </Button>
                <Button variant="danger" disabled={action.busy}>
                  Decline proposal
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted">
                {data.validUntil ? `Valid until ${formatDate(data.validUntil)}. ` : ""}Questions? Contact {data.from.contact?.name}
                {data.from.contact?.email ? ` (${data.from.contact.email})` : ""}.
              </p>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setMode("decline")}>
                  Decline
                </Button>
                <Button variant="accent" onClick={() => setMode("accept")}>
                  <CheckCircle2 className="size-4" /> Accept
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
