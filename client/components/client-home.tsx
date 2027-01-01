"use client";

import { AlertCircle, CalendarCheck, CalendarRange, CheckCircle2, Download, FileCheck2, Flag, Mail, MessageSquarePlus, ReceiptText, Star } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Spinner, Textarea, cn, formatDate, formatMoney, labelize } from "@/components/ui";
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

const PROJECT_COLORS = [
  "from-[#f06a6a] to-[#ff8474]",
  "from-blue-500 to-blue-400",
  "from-violet-500 to-violet-400",
  "from-emerald-500 to-emerald-400",
  "from-amber-500 to-amber-400",
  "from-teal-500 to-teal-400",
];

function projectColor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h << 5) - h + id.charCodeAt(i);
  return PROJECT_COLORS[Math.abs(h) % PROJECT_COLORS.length];
}

function statusTone(status: string): "green" | "amber" | "blue" | undefined {
  if (status === "active") return "green";
  if (status === "on_hold") return "amber";
  if (status === "completed") return "blue";
  return undefined;
}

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
      <div className="flex items-center justify-between gap-2 border-b border-border/80 px-4 py-3 bg-surface-2/30">
        <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-tight text-muted">
          <Icon className="size-3.5" /> {title}
        </span>
        {action}
      </div>
      {children}
    </Card>
  );
}

function StatTile({ icon: Icon, value, label, iconBg, iconColor }: { icon: typeof Flag; value: React.ReactNode; label: string; iconBg: string; iconColor: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4 shadow-xs">
      <div className={cn("mb-3 flex size-9 items-center justify-center rounded-xl", iconBg)}>
        <Icon className={cn("size-4.5", iconColor)} />
      </div>
      <div className="text-[28px] font-bold leading-none tracking-tight text-foreground">{value}</div>
      <div className="mt-1.5 text-xs text-muted">{label}</div>
    </div>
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
  const hasOverdueInvoice = unpaid.some((i) => i.overdue);

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="animate-rise relative overflow-hidden rounded-3xl border border-white/[0.06] bg-obsidian px-6 py-8 text-white shadow-pop md:px-10 md:py-11">
        <div className="hero-glow pointer-events-none absolute -top-48 left-1/2 size-[560px] -translate-x-1/2" />
        <div className="dot-grid-dark pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            {data.client.name && (
              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/50">{data.client.name}</div>
            )}
            <h1 className="mt-3 text-[34px] leading-[1.06] font-bold tracking-[-0.04em] text-white md:text-[46px]">
              Hi {firstName} 👋
            </h1>
            <p className="mt-3 max-w-lg text-sm leading-6 text-white/65">
              {toReview > 0
                ? `${toReview} item${toReview === 1 ? " needs" : "s need"} your review.`
                : "Nothing needs your review right now."}{" "}
              {data.projects.length} project{data.projects.length === 1 ? "" : "s"} in progress.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#fbe2e7] px-4 py-2 text-[12.5px] font-semibold text-[#901f37]">
                {data.projects.length} project{data.projects.length === 1 ? "" : "s"}
              </span>
              <span className="rounded-full bg-white/[0.08] px-4 py-2 text-[12.5px] font-semibold text-white/85">
                {data.recent.length} done recently
              </span>
              {toReview > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-4 py-2 text-[12.5px] font-semibold text-amber-300">
                  <span className="size-1.5 rounded-full bg-amber-300" />
                  {toReview} awaiting review
                </span>
              )}
            </div>
          </div>
          {toReview > 0 && (
            <a
              href="#review"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-[13px] font-semibold text-[#101113] shadow-sm transition-all hover:-translate-y-0.5 hover:bg-white/90"
            >
              <FileCheck2 className="size-4 text-amber-500" />
              Review items
            </a>
          )}
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Flag} value={data.projects.length} label="Projects" iconBg="bg-blue-500/10" iconColor="text-blue-500" />
        <StatTile
          icon={FileCheck2}
          value={<span className={toReview > 0 ? "text-amber-500" : "text-emerald-500"}>{toReview}</span>}
          label="Waiting for you"
          iconBg={toReview > 0 ? "bg-amber-500/10" : "bg-emerald-500/10"}
          iconColor={toReview > 0 ? "text-amber-500" : "text-emerald-500"}
        />
        <StatTile icon={CheckCircle2} value={data.recent.length} label="Done in last 2 weeks" iconBg="bg-emerald-500/10" iconColor="text-emerald-500" />
        <StatTile
          icon={ReceiptText}
          value={<span className={hasOverdueInvoice ? "text-danger" : ""}>{unpaid.length}</span>}
          label="Unpaid invoices"
          iconBg={hasOverdueInvoice ? "bg-danger/10" : "bg-surface-2"}
          iconColor={hasOverdueInvoice ? "text-danger" : "text-muted"}
        />
      </div>

      {/* Review Banner */}
      {toReview > 0 && (
        <div id="review" className="overflow-hidden rounded-2xl border border-amber-500/20 bg-amber-500/5">
          <div className="flex items-center gap-2 border-b border-amber-500/15 px-4 py-3">
            <AlertCircle className="size-4 text-amber-500" />
            <span className="text-sm font-semibold text-amber-700 dark:text-amber-400">Needs your attention</span>
            <span className="ml-auto rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-600 dark:text-amber-300">{toReview}</span>
          </div>
          <div className="divide-y divide-amber-500/10">
            {data.awaitingReview.map((d) => (
              <Link key={d._id} href={`/work-items/${d._id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-amber-500/5">
                <Badge tone="blue">deliverable</Badge>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{d.title}</span>
                <span className="text-xs text-muted">{d.project}</span>
                <span className="text-xs font-semibold text-accent">Review →</span>
              </Link>
            ))}
            {data.changeRequests.map((c) => (
              <Link key={c._id} href={`/projects/${c.projectId}`} className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-amber-500/5">
                <Badge tone="amber">change request</Badge>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {c.number} · {c.title}
                </span>
                <span className="text-xs text-muted">
                  {[c.hoursImpact ? `+${c.hoursImpact}h` : null, c.estimatedCost ? `cost ${c.estimatedCost}` : null, c.newEndDate ? `new end ${formatDate(c.newEndDate)}` : null].filter(Boolean).join(" · ")}
                </span>
                <span className="text-xs font-semibold text-accent">Decide →</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {/* Projects Grid */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold uppercase tracking-tight text-muted">Your projects</h2>
              <span className="text-xs text-muted">{data.projects.length} total</span>
            </div>
            {data.projects.length === 0 ? (
              <Card><Empty text="No projects yet." /></Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {data.projects.map((p) => (
                  <Link
                    key={p._id}
                    href={`/projects/${p._id}`}
                    className="group block rounded-2xl border border-border bg-surface p-4 shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-card"
                  >
                    <div className="mb-3 flex items-start gap-3">
                      <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-sm font-bold text-white shadow-xs", projectColor(p._id))}>
                        {p.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[10px] text-muted">{p.code}</span>
                          {p.status !== "active" && (
                            <Badge tone={statusTone(p.status)}>{p.status}</Badge>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-[14px] font-semibold text-foreground group-hover:text-accent transition-colors">{p.name}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                        <div
                          className={cn("h-full rounded-full transition-[width] duration-300", p.progress.percent === 100 ? "bg-emerald-500" : p.progress.overdue > 0 ? "bg-danger" : "bg-accent")}
                          style={{ width: `${p.progress.percent}%` }}
                        />
                      </div>
                      <span className="shrink-0 text-right text-xs tabular-nums text-muted">{p.progress.percent}%</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-muted">
                      <span>{p.progress.done}/{p.progress.total} tasks</span>
                      {p.progress.overdue > 0 && <span className="font-medium text-danger">{p.progress.overdue} overdue</span>}
                      {p.dueDate && <span className="ml-auto">Due {formatDate(p.dueDate)}</span>}
                    </div>
                    {p.nextMilestone && (
                      <div className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-surface-2/60 px-2.5 py-1.5 text-xs text-muted">
                        <CalendarCheck className="size-3 shrink-0 text-accent" />
                        <span className="truncate">
                          Next: <span className="font-medium text-foreground">{p.nextMilestone.name}</span>
                          {p.nextMilestone.dueDate && ` · ${formatDate(p.nextMilestone.dueDate)}`}
                        </span>
                      </div>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Timeline */}
          {planned.length > 0 && (
            <Panel
              title="Project timeline"
              icon={CalendarRange}
              action={<span className="hidden text-[10px] text-muted sm:inline">◆ milestone · bar = phase · | today · red = late</span>}
            >
              <div className="divide-y divide-border">
                {planned.map((p) => (
                  <ProjectTimeline key={p._id} project={p} />
                ))}
              </div>
            </Panel>
          )}

          {/* Recently Completed */}
          <Panel title="Recently completed" icon={CheckCircle2}>
            {data.recent.length === 0 ? (
              <Empty text="Nothing completed in the last two weeks." />
            ) : (
              <div className="divide-y divide-border">
                {data.recent.map((r) => (
                  <Link key={r._id} href={`/work-items/${r._id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-surface-2/60">
                    <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                    <span className="min-w-0 flex-1 truncate font-medium">{r.title}</span>
                    <span className="shrink-0 text-xs text-muted">{r.project}</span>
                    <span className="shrink-0 w-20 text-right text-xs tabular-nums text-muted">{formatDate(r.completedAt)}</span>
                  </Link>
                ))}
              </div>
            )}
          </Panel>
        </div>

        {/* Right Column */}
        <div className="space-y-5">
          {/* Coming up */}
          <Panel title="Coming up" icon={CalendarCheck}>
            {data.milestones.length === 0 ? (
              <Empty text="No milestones in the next 30 days." />
            ) : (
              <div className="divide-y divide-border">
                {data.milestones.map((m) => (
                  <div key={m._id} className="flex items-center gap-3 px-4 py-2.5">
                    <CalendarCheck className="size-3.5 shrink-0 text-accent" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{m.name}</div>
                      <div className="text-xs text-muted">{m.project}</div>
                    </div>
                    {m.dueDate && <span className="shrink-0 text-xs tabular-nums text-muted">{formatDate(m.dueDate)}</span>}
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {/* Rate */}
          {(data.toRate.length > 0 || thanked) && (
            <Panel title="How did we do?" icon={Star}>
              {thanked && (
                <div className="border-b border-border px-4 py-3 text-sm text-success">
                  Thanks for your rating! Your team has been told.
                </div>
              )}
              <div className="divide-y divide-border">
                {data.toRate.map((t) => (
                  <RateItem
                    key={`${t.projectId}-${t.milestoneId ?? "project"}`}
                    item={t}
                    onDone={() => {
                      setThanked(true);
                      reload();
                    }}
                  />
                ))}
              </div>
            </Panel>
          )}

          {/* Invoices */}
          <Panel
            title="Invoices"
            icon={ReceiptText}
            action={
              outstanding.length > 0 ? (
                <span className="text-[10px] text-muted">
                  {outstanding.map(([c, v]) => formatMoney(v, c)).join(" + ")} outstanding
                </span>
              ) : undefined
            }
          >
            <ErrorText error={action.error} />
            {data.invoices.length === 0 ? (
              <Empty text="No invoices yet." />
            ) : (
              <div className="divide-y divide-border">
                {data.invoices.map((i) => (
                  <div key={i._id} className="flex items-center gap-2 px-4 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{i.number}</div>
                      <div className={cn("text-xs", i.overdue ? "font-semibold text-danger" : i.status === "paid" ? "text-emerald-600 dark:text-emerald-400" : "text-muted")}>
                        {i.status === "paid" ? "Paid" : `Due ${formatDate(i.dueDate)}${i.overdue ? " · overdue" : ""}`}
                      </div>
                    </div>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{formatMoney(money(i.total), i.currency)}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Download PDF"
                      disabled={action.busy}
                      onClick={() => action.run(() => download(`/portal/invoices/${i._id}/pdf`, `${i.number}.pdf`))}
                    >
                      <Download className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          {/* Requests */}
          <Panel title="Your requests" icon={MessageSquarePlus}>
            {data.requests.length === 0 ? (
              <Empty text="Raise a request from any project page." />
            ) : (
              <div className="divide-y divide-border">
                {data.requests.map((r) => (
                  <Link key={r._id} href={`/work-items/${r._id}`} className="flex items-center gap-2 px-4 py-2.5 transition-colors hover:bg-surface-2/60">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.title}</span>
                    <Badge>{labelize(r.status)}</Badge>
                  </Link>
                ))}
              </div>
            )}
          </Panel>

          {/* Team Contacts */}
          {data.contacts.length > 0 && (
            <Panel title="Your team contacts" icon={Mail}>
              <div className="divide-y divide-border">
                {data.contacts.map((c, i) => (
                  <a key={c.email ?? i} href={c.email ? `mailto:${c.email}` : undefined} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-2/60">
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-xs font-bold text-accent">
                      {c.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{c.name}</div>
                      <div className="text-xs text-muted">
                        {[c.designation, c.project].filter(Boolean).join(" · ")}
                        {c.email && <span className="block truncate">{c.email}</span>}
                      </div>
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
