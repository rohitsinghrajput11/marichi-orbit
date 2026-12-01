"use client";

import { CalendarRange, CheckCircle2, Download, FileCheck2, Flag, Mail, MessageSquarePlus, ReceiptText, Star } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Spinner, Stat, Textarea, cn, formatDate, formatMoney } from "@/components/ui";
import { api, download, money } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";

type Home = {
  client: { name?: string };
  projects: { _id: string; code: string; name: string; status: string; dueDate?: string; progress: { total: number; done: number; percent: number; overdue: number }; nextMilestone?: { name: string; dueDate?: string }; timeline: PlanItem[] }[];
  awaitingReview: { _id: string; key: string; title: string; dueDate?: string; project: string }[];
  changeRequests: { _id: string; number: string; title: string; project: string; projectId: string; hoursImpact?: number; newEndDate?: string; estimatedCost?: string }[];
  milestones: { _id: string; name: string; dueDate?: string; project: string; projectId: string }[];
  recent: { _id: string; key: string; title: string; completedAt: string; project: string }[];
  requests: { _id: string; key: string; title: string; status: string; project: string }[];
  invoices: { _id: string; number: string; total: string; currency: string; status: string; issueDate: string; dueDate: string; project?: string; overdue: boolean }[];
  contacts: { name: string; email: string; designation?: string; project?: string }[];
  toRate: ToRate[];
};

type PlanItem = { _id: string; name: string; kind: "phase" | "milestone"; startDate?: string; dueDate?: string; status: string; completedAt?: string; late: boolean };
type ToRate = { projectId: string; milestoneId?: string; project: string; projectName?: string; label: string };

const DAY = 86400000;

function ProjectTimeline({ project }: { project: Home["projects"][number] }) {
  const dated = project.timeline.filter((m) => m.dueDate || m.startDate);
  if (!dated.length) return null;
  const times = dated.flatMap((m) => [m.startDate, m.dueDate].filter(Boolean).map((d) => new Date(d!).getTime()));
  const now = Date.now();
  const first = Math.min(...times, now);
  const last = Math.max(...times, now);
  const min = first - 3 * DAY;
  const max = last + 3 * DAY;
  const at = (t: number) => ((t - min) / (max - min)) * 100;
  const atDate = (d: string) => at(new Date(d).getTime());
  const tone = (m: PlanItem) => (m.status === "completed" ? "bg-emerald-500" : m.late ? "bg-danger" : m.status === "in_progress" ? "bg-info" : "bg-muted/60");
  return (
    <div className="px-4 py-3.5">
      <div className="mb-2 flex flex-wrap items-center gap-x-2 text-sm">
        <span className="font-mono text-xs text-muted">{project.code}</span>
        <span className="font-semibold">{project.name}</span>
      </div>
      <div className="relative h-7 rounded-lg bg-surface-2">
        <div className="absolute -inset-y-1 w-0.5 rounded-full bg-foreground/70" style={{ left: `${at(now)}%` }} title="Today" />
        {dated.map((m) =>
          m.kind === "phase" && m.startDate && m.dueDate ? (
            <div key={m._id} title={`${m.name} · ${formatDate(m.startDate)} – ${formatDate(m.dueDate)}`} className={cn("absolute top-1.5 h-4 rounded-full opacity-40", tone(m))} style={{ left: `${atDate(m.startDate)}%`, width: `${Math.max(1, atDate(m.dueDate) - atDate(m.startDate))}%` }} />
          ) : (
            <div key={m._id} title={`${m.name} · ${formatDate(m.dueDate ?? m.startDate)}`} className={cn("absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[2px] ring-2 ring-surface", tone(m))} style={{ left: `${atDate((m.dueDate ?? m.startDate)!)}%` }} />
          )
        )}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted">
        <span>{formatDate(new Date(first).toISOString())}</span>
        <span>{formatDate(new Date(last).toISOString())}</span>
      </div>
      <ul className="mt-2.5 grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
        {dated.map((m) => (
          <li key={m._id} className="flex min-w-0 items-center gap-2 text-xs">
            <span className={cn("size-2 shrink-0 rounded-full", tone(m))} />
            <span className={cn("min-w-0 flex-1 truncate", m.status === "completed" && "text-muted line-through")}>
              {m.kind === "phase" ? "Phase: " : ""}
              {m.name}
            </span>
            <span className={cn("shrink-0 tabular-nums", m.late ? "font-semibold text-danger" : "text-muted")}>{m.status === "completed" ? `Done ${formatDate(m.completedAt ?? m.dueDate)}` : formatDate(m.dueDate ?? m.startDate)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RateItem({ item, onDone }: { item: ToRate; onDone: () => void }) {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const action = useAction();
  const submit = () =>
    action.run(async () => {
      await api("/portal/ratings", { body: { projectId: item.projectId, milestoneId: item.milestoneId, rating, comment: comment.trim() || undefined } });
      onDone();
    });
  return (
    <div className="space-y-2.5 px-4 py-3.5">
      <div className="text-sm">
        <span className="font-semibold">{item.label}</span>
        <span className="text-muted"> · {item.projectName ?? item.project}</span>
      </div>
      <div className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-label={`${n} star${n === 1 ? "" : "s"}`} onMouseEnter={() => setHover(n)} onClick={() => setRating(n)} className="cursor-pointer rounded p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Star className={cn("size-6 transition-colors", (hover || rating) >= n ? "fill-amber-400 text-amber-400" : "text-border-strong")} />
          </button>
        ))}
      </div>
      {rating > 0 && (
        <>
          <Textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={rating >= 4 ? "What went well? (optional)" : "What could we do better? (optional)"} maxLength={2000} />
          <ErrorText error={action.error} />
          <Button size="sm" variant="accent" disabled={action.busy} onClick={submit}>
            Send rating
          </Button>
        </>
      )}
    </div>
  );
}

function Panel({ title, icon: Icon, children, action }: { title: string; icon: typeof Flag; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="size-4 text-muted" /> {title}
        </span>
        {action}
      </div>
      {children}
    </Card>
  );
}

export function ClientHome() {
  const { me } = useAuth();
  const { data, error, loading, reload } = useApi<Home>("/portal/home");
  const action = useAction();
  const [thanked, setThanked] = useState(false);

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorText error={error ?? "Could not load your portal"} />;

  const firstName = me?.user.name?.split(" ")[0] ?? "there";
  const toReview = data.awaitingReview.length + data.changeRequests.length;
  const unpaid = data.invoices.filter((i) => i.status === "sent");
  const outstanding = Object.entries(unpaid.reduce<Record<string, number>>((acc, i) => ({ ...acc, [i.currency]: (acc[i.currency] ?? 0) + (money(i.total) ?? 0) }), {}));
  const planned = data.projects.filter((p) => p.timeline?.some((m) => m.dueDate || m.startDate));

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-3xl bg-obsidian px-6 py-7 text-white sm:px-8">
        <div className="dot-grid-dark absolute inset-0 opacity-40" />
        <div className="relative">
          <div className="text-xs font-medium uppercase tracking-wider text-white/60">{data.client.name}</div>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Hi {firstName} 👋</h1>
          <p className="mt-1 max-w-xl text-sm text-white/70">
            {toReview ? `${toReview} item${toReview === 1 ? " needs" : "s need"} your review.` : "Nothing needs your review right now."} {data.projects.length} active project{data.projects.length === 1 ? "" : "s"}.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Flag} label="Active projects" value={data.projects.length} />
        <Stat icon={FileCheck2} label="Waiting for you" value={<span className={toReview ? "text-accent" : ""}>{toReview}</span>} sub="deliverables & change requests" />
        <Stat icon={CheckCircle2} label="Done in last 2 weeks" value={data.recent.length} />
        <Stat icon={ReceiptText} label="Unpaid invoices" value={<span className={unpaid.some((i) => i.overdue) ? "text-danger" : ""}>{unpaid.length}</span>} />
      </div>

      {toReview > 0 && (
        <Panel title="Needs your review" icon={FileCheck2}>
          <div className="divide-y divide-border">
            {data.awaitingReview.map((d) => (
              <Link key={d._id} href={`/work-items/${d._id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2/60">
                <Badge tone="blue">deliverable</Badge>
                <span className="min-w-0 flex-1 truncate font-medium">{d.title}</span>
                <span className="text-xs text-muted">{d.project}</span>
                <span className="text-xs font-semibold text-accent">Review →</span>
              </Link>
            ))}
            {data.changeRequests.map((c) => (
              <Link key={c._id} href={`/projects/${c.projectId}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-surface-2/60">
                <Badge tone="amber">change request</Badge>
                <span className="min-w-0 flex-1 truncate font-medium">
                  {c.number} · {c.title}
                </span>
                <span className="text-xs text-muted">{[c.hoursImpact ? `+${c.hoursImpact}h` : null, c.estimatedCost ? `cost ${c.estimatedCost}` : null, c.newEndDate ? `new end ${formatDate(c.newEndDate)}` : null].filter(Boolean).join(" · ")}</span>
                <span className="text-xs font-semibold text-accent">Decide →</span>
              </Link>
            ))}
          </div>
        </Panel>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Panel title="Your projects" icon={Flag}>
            {data.projects.length === 0 ? (
              <Empty text="No active projects yet." />
            ) : (
              <div className="divide-y divide-border">
                {data.projects.map((p) => (
                  <Link key={p._id} href={`/projects/${p._id}`} className="block px-4 py-3.5 hover:bg-surface-2/60">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono text-xs text-muted">{p.code}</span>
                      <span className="flex-1 font-semibold">{p.name}</span>
                      {p.dueDate && <span className="text-xs text-muted">Target {formatDate(p.dueDate)}</span>}
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                        <div className={cn("h-full rounded-full", p.progress.percent === 100 ? "bg-emerald-500" : "bg-accent")} style={{ width: `${p.progress.percent}%` }} />
                      </div>
                      <span className="w-24 text-right text-xs tabular-nums text-muted">
                        {p.progress.percent}% · {p.progress.done}/{p.progress.total}
                      </span>
                    </div>
                    {p.nextMilestone && (
                      <div className="mt-1.5 text-xs text-muted">
                        Next: <span className="text-foreground">{p.nextMilestone.name}</span>
                        {p.nextMilestone.dueDate ? ` · ${formatDate(p.nextMilestone.dueDate)}` : ""}
                      </div>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </Panel>

          {planned.length > 0 && (
            <Panel title="Project timeline" icon={CalendarRange} action={<span className="hidden text-xs text-muted sm:inline">◆ milestone · bar = phase · | today · red = late</span>}>
              <div className="divide-y divide-border">
                {planned.map((p) => (
                  <ProjectTimeline key={p._id} project={p} />
                ))}
              </div>
            </Panel>
          )}

          <Panel title="Recently completed" icon={CheckCircle2}>
            {data.recent.length === 0 ? (
              <Empty text="Nothing completed in the last two weeks." />
            ) : (
              <div className="divide-y divide-border">
                {data.recent.map((r) => (
                  <Link key={r._id} href={`/work-items/${r._id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-surface-2/60">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                    <span className="min-w-0 flex-1 truncate">{r.title}</span>
                    <span className="text-xs text-muted">{r.project}</span>
                    <span className="w-20 text-right text-xs text-muted">{formatDate(r.completedAt)}</span>
                  </Link>
                ))}
              </div>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Coming up" icon={Flag}>
            {data.milestones.length === 0 ? (
              <Empty text="No milestones in the next 30 days." />
            ) : (
              <div className="divide-y divide-border">
                {data.milestones.map((m) => (
                  <div key={m._id} className="px-4 py-2.5 text-sm">
                    <div className="font-medium">{m.name}</div>
                    <div className="text-xs text-muted">
                      {m.project} · {formatDate(m.dueDate)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {(data.toRate.length > 0 || thanked) && (
            <Panel title="How did we do?" icon={Star}>
              {thanked && <div className="border-b border-border px-4 py-3 text-sm text-success">Thanks for your rating! Your team has been told.</div>}
              <div className="divide-y divide-border">
                {data.toRate.map((t) => (
                  <RateItem key={`${t.projectId}-${t.milestoneId ?? "project"}`} item={t}
                    onDone={() => {
                      setThanked(true);
                      reload();
                    }}
                  />
                ))}
              </div>
            </Panel>
          )}

          <Panel title="Invoices" icon={ReceiptText} action={outstanding.length ? <span className="text-xs text-muted">Outstanding {outstanding.map(([c, v]) => formatMoney(v, c)).join(" + ")}</span> : undefined}>
            <ErrorText error={action.error} />
            {data.invoices.length === 0 ? (
              <Empty text="No invoices yet." />
            ) : (
              <div className="divide-y divide-border">
                {data.invoices.map((i) => (
                  <div key={i._id} className="flex items-center gap-2 px-4 py-2.5 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{i.number}</div>
                      <div className={cn("text-xs", i.overdue ? "font-semibold text-danger" : "text-muted")}>{i.status === "paid" ? "Paid" : `Due ${formatDate(i.dueDate)}${i.overdue ? " · overdue" : ""}`}</div>
                    </div>
                    <span className="tabular-nums font-medium">{formatMoney(money(i.total), i.currency)}</span>
                    <Button size="sm" variant="ghost" title="Download PDF" disabled={action.busy} onClick={() => action.run(() => download(`/portal/invoices/${i._id}/pdf`, `${i.number}.pdf`))}>
                      <Download className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Your requests" icon={MessageSquarePlus}>
            {data.requests.length === 0 ? (
              <Empty text="Raise a request from any project page." />
            ) : (
              <div className="divide-y divide-border">
                {data.requests.map((r) => (
                  <Link key={r._id} href={`/work-items/${r._id}`} className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-surface-2/60">
                    <span className="min-w-0 flex-1 truncate">{r.title}</span>
                    <Badge>{r.status}</Badge>
                  </Link>
                ))}
              </div>
            )}
          </Panel>

          {data.contacts.length > 0 && (
            <Panel title="Your team contacts" icon={Mail}>
              <div className="divide-y divide-border">
                {data.contacts.map((c) => (
                  <a key={c.email} href={`mailto:${c.email}`} className="block px-4 py-2.5 text-sm hover:bg-surface-2/60">
                    <div className="font-medium">{c.name}</div>
                    <div className="text-xs text-muted">
                      {[c.designation, c.project].filter(Boolean).join(" · ")} · {c.email}
                    </div>
                  </a>
                ))}
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
