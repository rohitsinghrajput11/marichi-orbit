"use client";

import { AlertTriangle, CalendarCheck, CheckCircle2, Clock, FileText, MessageSquare, Star, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Modal, PageHeader, Spinner, cn, formatDate, formatMoney, labelize } from "@/components/ui";
import { api, money } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";

type Project = {
  _id: string;
  code: string;
  name: string;
  status: string;
  startDate?: string;
  dueDate?: string;
  progress: { total: number; done: number; percent: number; overdue: number };
  nextMilestone?: { name: string; dueDate?: string };
  timeline: { _id: string; name: string; kind: string; startDate?: string; dueDate?: string; status: string; late: boolean }[];
};

type PortalData = {
  client: { name: string };
  projects: Project[];
  awaitingReview: { _id: string; key: string; title: string; dueDate?: string; project: string }[];
  changeRequests: { _id: string; number: number; title: string; project: string; hoursImpact?: number; newEndDate?: string; estimatedCost?: string }[];
  milestones: { _id: string; name: string; dueDate?: string; project: string }[];
  recent: { _id: string; key: string; title: string; completedAt: string; project: string }[];
  requests: { _id: string; key: string; title: string; status: string; createdAt: string; project: string }[];
  invoices: { _id: string; number: string; total: number; currency: string; status: string; issueDate: string; dueDate?: string; project?: string; overdue: boolean }[];
  toRate: { projectId: string; milestoneId?: string; project?: string; projectName?: string; label: string }[];
  contacts: { name: string; email?: string; designation?: string; project: string }[];
};

function ProgressBar({ percent, overdue }: { percent: number; overdue: number }) {
  return (
    <div className="mt-2">
      <div className="mb-1 flex justify-between text-xs text-muted">
        <span>{percent}% complete</span>
        {overdue > 0 && <span className="text-danger">{overdue} overdue</span>}
      </div>
      <div className="h-1.5 w-full rounded-full bg-surface-2">
        <div className={cn("h-1.5 rounded-full transition-all", overdue > 0 ? "bg-danger" : "bg-accent")} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function RateModal({ item, onClose, onDone }: { item: PortalData["toRate"][number]; onClose: () => void; onDone: () => void }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const { busy, error, run } = useAction();
  return (
    <Modal open onClose={onClose} title={`Rate: ${item.label}`}>
      <div className="space-y-4">
        <div className="flex justify-center gap-2">
          {[1, 2, 3, 4, 5].map((s) => (
            <button key={s} type="button" onClick={() => setRating(s)} className={cn("text-3xl transition-transform hover:scale-110 cursor-pointer", s <= rating ? "text-yellow-400" : "text-muted")}>
              ★
            </button>
          ))}
        </div>
        <textarea
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/40"
          rows={3}
          placeholder="Optional comment…"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="accent" disabled={busy || rating === 0} onClick={() => run(async () => { await api("/portal/ratings", { body: { projectId: item.projectId, milestoneId: item.milestoneId, rating, comment: comment.trim() || undefined } }); onDone(); })}>
            Submit rating
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default function PortalPage() {
  const { me } = useAuth();
  const { data, error, loading, reload } = useApi<PortalData>(me?.user.isExternal ? "/portal/home" : null);
  const [rating, setRating] = useState<PortalData["toRate"][number] | null>(null);

  if (!me?.user.isExternal) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <AlertTriangle className="mb-3 size-10 text-muted" />
        <p className="text-muted">The client portal is only accessible to external client accounts.</p>
      </div>
    );
  }

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorText error={error ?? "Could not load portal"} />;

  const { client, projects, awaitingReview, changeRequests, milestones, recent, requests, invoices, toRate, contacts } = data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${client.name}`}
        description="Your project portal — track progress, review deliverables and manage requests."
      />

      {toRate.length > 0 && (
        <Card className="border-accent/20 bg-accent/5 p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-accent">
            <Star className="size-4" /> We'd love your feedback
          </div>
          <div className="flex flex-wrap gap-2">
            {toRate.map((item, i) => (
              <Button key={i} size="sm" variant="secondary" onClick={() => setRating(item)}>
                Rate: {item.label}
              </Button>
            ))}
          </div>
        </Card>
      )}

      {awaitingReview.length > 0 && (
        <div className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <CheckCircle2 className="size-4 text-amber-500" /> Deliverables awaiting your review ({awaitingReview.length})
          </h2>
          <Card className="divide-y divide-border">
            {awaitingReview.map((d) => (
              <div key={d._id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <span className="font-medium">{d.title}</span>
                  <div className="text-xs text-muted">{d.project} · {d.key}{d.dueDate ? ` · due ${formatDate(d.dueDate)}` : ""}</div>
                </div>
                <Link href={`/work-items/${d._id}`} className="shrink-0 text-xs font-medium text-accent hover:underline">Review →</Link>
              </div>
            ))}
          </Card>
        </div>
      )}

      <div className="space-y-2">
        <h2 className="text-sm font-semibold">Projects ({projects.length})</h2>
        {projects.length === 0 ? (
          <Card><Empty text="No active projects." /></Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {projects.map((p) => (
              <Card key={p._id} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs text-muted">{p.code}</span>
                    <div className="font-semibold">{p.name}</div>
                  </div>
                  <Badge>{p.status}</Badge>
                </div>
                <ProgressBar percent={p.progress.percent} overdue={p.progress.overdue} />
                <div className="text-xs text-muted">{p.progress.done} of {p.progress.total} tasks done</div>
                {p.nextMilestone && (
                  <div className="flex items-center gap-1.5 text-xs text-muted">
                    <CalendarCheck className="size-3.5" />
                    Next milestone: <span className="font-medium text-foreground">{p.nextMilestone.name}</span>
                    {p.nextMilestone.dueDate && ` · ${formatDate(p.nextMilestone.dueDate)}`}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>

      {milestones.length > 0 && (
        <div className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <CalendarCheck className="size-4 text-muted" /> Upcoming milestones
          </h2>
          <Card className="divide-y divide-border">
            {milestones.map((m) => (
              <div key={m._id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <span className="font-medium">{m.name}</span>
                  <div className="text-xs text-muted">{m.project}</div>
                </div>
                {m.dueDate && <span className="text-xs text-muted">{formatDate(m.dueDate)}</span>}
              </div>
            ))}
          </Card>
        </div>
      )}

      {changeRequests.length > 0 && (
        <div className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <AlertTriangle className="size-4 text-amber-500" /> Change requests pending your review ({changeRequests.length})
          </h2>
          <Card className="divide-y divide-border">
            {changeRequests.map((cr) => (
              <div key={cr._id} className="px-4 py-3 text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-muted">CR-{cr.number}</span>
                  <span className="font-medium">{cr.title}</span>
                  <span className="ml-auto text-xs text-muted">{cr.project}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap gap-3 text-xs text-muted">
                  {cr.hoursImpact !== undefined && <span>{cr.hoursImpact > 0 ? "+" : ""}{cr.hoursImpact}h impact</span>}
                  {cr.newEndDate && <span>New end date: {formatDate(cr.newEndDate)}</span>}
                  {cr.estimatedCost && <span>Est. cost: {cr.estimatedCost}</span>}
                </div>
              </div>
            ))}
          </Card>
        </div>
      )}

      {invoices.length > 0 && (
        <div className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <FileText className="size-4 text-muted" /> Invoices
          </h2>
          <Card className="divide-y divide-border">
            {invoices.map((inv) => (
              <div key={inv._id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <span className="font-medium">{inv.number}</span>
                  {inv.project && <span className="ml-1.5 text-xs text-muted">{inv.project}</span>}
                  <div className="text-xs text-muted">
                    {formatDate(inv.issueDate)}{inv.dueDate ? ` · due ${formatDate(inv.dueDate)}` : ""}
                    {inv.overdue && <span className="ml-1.5 font-medium text-danger">Overdue</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{formatMoney(money(inv.total), inv.currency)}</span>
                  <Badge tone={inv.status === "paid" ? "green" : inv.overdue ? "red" : "amber"}>{inv.status}</Badge>
                  <a href={`/api/v1/portal/invoices/${inv._id}/pdf`} target="_blank" rel="noreferrer" className="text-xs font-medium text-accent hover:underline">PDF</a>
                </div>
              </div>
            ))}
          </Card>
        </div>
      )}

      {requests.length > 0 && (
        <div className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <MessageSquare className="size-4 text-muted" /> My requests
          </h2>
          <Card className="divide-y divide-border">
            {requests.map((r) => (
              <div key={r._id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <span className="font-medium">{r.title}</span>
                  <div className="text-xs text-muted">{r.project} · {r.key} · {formatDate(r.createdAt)}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge>{labelize(r.status)}</Badge>
                  <Link href={`/work-items/${r._id}`} className="text-xs font-medium text-accent hover:underline">View →</Link>
                </div>
              </div>
            ))}
          </Card>
        </div>
      )}

      {recent.length > 0 && (
        <div className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Clock className="size-4 text-muted" /> Recently completed
          </h2>
          <Card className="divide-y divide-border">
            {recent.map((r) => (
              <div key={r._id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <span className="font-medium">{r.title}</span>
                  <div className="text-xs text-muted">{r.project} · {r.key}</div>
                </div>
                <span className="text-xs text-muted">{formatDate(r.completedAt)}</span>
              </div>
            ))}
          </Card>
        </div>
      )}

      {contacts.length > 0 && (
        <div className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Users className="size-4 text-muted" /> Your contacts
          </h2>
          <Card className="divide-y divide-border">
            {contacts.map((c, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-3 text-sm">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-semibold text-accent">
                  {c.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="font-medium">{c.name}</span>
                  {c.designation && <span className="ml-1.5 text-xs text-muted">{c.designation}</span>}
                  {c.email && <div className="text-xs text-muted">{c.email}</div>}
                </div>
                <span className="text-xs text-muted">{c.project}</span>
              </div>
            ))}
          </Card>
        </div>
      )}

      {rating && (
        <RateModal
          item={rating}
          onClose={() => setRating(null)}
          onDone={() => {
            setRating(null);
            reload();
          }}
        />
      )}
    </div>
  );
}
