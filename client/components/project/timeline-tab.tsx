"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Card, Empty, ErrorText, Select, Spinner, cn, formatDate, localToday } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { Project } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";

type Item = { _id: string; key: string; title: string; type: string; status: string; startDate?: string; dueDate?: string; parentId?: string };
type Timeline = {
  items: Item[];
  dependencies: { workItemId: string; dependsOnWorkItemId: string }[];
  milestones: { _id: string; name: string; dueDate?: string; status: string; kind: string }[];
  criticalPath: { durationDays: number; itemIds: string[] };
};

const DAY = 86400000;
const ROW = 34;
const utc = (s: string) => {
  const d = new Date(s);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
};
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

const COLORS: Record<string, string> = {
  done: "bg-emerald-500",
  accepted: "bg-emerald-500",
  in_progress: "bg-accent",
  in_review: "bg-violet-500",
  blocked: "bg-amber-500",
  submitted_to_client: "bg-sky-500",
};

type Drag = { id: string; mode: "move" | "start" | "end"; x: number; delta: number };

export function TimelineTab({ project }: { project: Project }) {
  const { me } = useAuth();
  const readOnly = !!me?.user.isExternal;
  const { data, error, loading, reload } = useApi<Timeline>(`/reports/projects/${project._id}/timeline`);
  const [zoom, setZoom] = useState("day");
  const [cascade, setCascade] = useState(true);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const action = useAction();
  const dragRef = useRef<Drag | null>(null);
  const width = zoom === "day" ? 30 : zoom === "week" ? 12 : 4;

  const { rows, unscheduled, start, days } = useMemo(() => {
    const items = data?.items ?? [];
    const scheduled = items.filter((i) => i.dueDate || i.startDate);
    const rows = scheduled
      .map((i) => {
        const s = utc(i.startDate ?? i.dueDate!);
        const e = utc(i.dueDate ?? i.startDate!);
        return { ...i, s: Math.min(s, e), e: Math.max(s, e) };
      })
      .sort((a, b) => a.s - b.s || a.e - b.e);
    const times = [...rows.flatMap((r) => [r.s, r.e]), ...(data?.milestones ?? []).filter((m) => m.dueDate).map((m) => utc(m.dueDate!)), utc(new Date().toISOString())];
    const min = Math.min(...times) - 3 * DAY;
    const max = Math.max(...times) + 10 * DAY;
    const startDay = new Date(min);
    const monday = min - ((startDay.getUTCDay() + 6) % 7) * DAY;
    return { rows, unscheduled: items.filter((i) => !i.dueDate && !i.startDate), start: monday, days: Math.max(28, Math.ceil((max - monday) / DAY)) };
  }, [data]);

  if (loading && !data) return <Spinner />;
  if (error || !data) return <ErrorText error={error ?? "Could not load the timeline"} />;

  const critical = new Set(data.criticalPath.itemIds);
  const x = (t: number) => ((t - start) / DAY) * width;
  const index = new Map(rows.map((r, i) => [r._id, i]));
  const shifted = (r: (typeof rows)[number]) => {
    if (!drag || drag.id !== r._id) return { s: r.s, e: r.e };
    const d = drag.delta * DAY;
    if (drag.mode === "move") return { s: r.s + d, e: r.e + d };
    if (drag.mode === "start") return { s: Math.min(r.s + d, r.e), e: r.e };
    return { s: r.s, e: Math.max(r.e + d, r.s) };
  };

  const begin = (e: React.PointerEvent, id: string, mode: Drag["mode"]) => {
    if (readOnly || action.busy) return;
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const d = { id, mode, x: e.clientX, delta: 0 };
    dragRef.current = d;
    setDrag(d);
  };
  const moveDrag = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const delta = Math.round((e.clientX - d.x) / width);
    if (delta !== d.delta) {
      dragRef.current = { ...d, delta };
      setDrag(dragRef.current);
    }
  };
  const end = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d || d.delta === 0) {
      setDrag(null);
      return;
    }
    const row = rows.find((r) => r._id === d.id)!;
    const next = shifted(row);
    action.run(async () => {
      try {
        const res = await api<{ shifted: { key: string }[]; skipped: string[] }>(`/work-items/${row._id}/reschedule`, {
          body: { startDate: iso(next.s), dueDate: iso(next.e), shiftDependents: cascade },
        });
        setNotice(`${row.key} moved to ${formatDate(iso(next.s))} – ${formatDate(iso(next.e))}${res.shifted.length ? `. Also moved: ${res.shifted.map((s) => s.key).join(", ")}` : ""}${res.skipped.length ? `. Could not move: ${res.skipped.join(", ")}` : ""}`);
      } finally {
        setDrag(null);
        await reload();
      }
    });
  };

  const months: { label: string; left: number; width: number }[] = [];
  for (let t = start; t < start + days * DAY; ) {
    const d = new Date(t);
    const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    const stop = Math.min(next, start + days * DAY);
    months.push({ label: d.toLocaleDateString(undefined, { month: "short", year: "numeric", timeZone: "UTC" }), left: x(t), width: x(stop) - x(t) });
    t = stop;
  }
  const today = utc(localToday());
  const total = days * width;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
          <span>{readOnly ? "Read-only view of the plan." : "Drag a bar to move it, or drag its edges to change start or due date."}</span>
          {data.criticalPath.itemIds.length > 1 && <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm ring-2 ring-danger" /> critical path ({data.criticalPath.durationDays} days)</span>}
        </div>
        <div className="flex items-center gap-2">
          {!readOnly && (
            <label className="flex cursor-pointer items-center gap-2 text-xs">
              <input type="checkbox" checked={cascade} onChange={(e) => setCascade(e.target.checked)} /> Move dependent tasks too
            </label>
          )}
          <Select value={zoom} onChange={(e) => setZoom(e.target.value)} options={[{ value: "day", label: "Days" }, { value: "week", label: "Weeks" }, { value: "month", label: "Months" }]} className="h-8 w-28 text-xs" />
        </div>
      </div>
      <ErrorText error={action.error} />
      {notice && <div className="rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-xs font-medium">{notice}</div>}

      {rows.length === 0 ? (
        <Card>
          <Empty text="No tasks have dates yet. Add start or due dates to see them here." />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="flex">
            <div className="w-56 shrink-0 border-r border-border bg-surface sm:w-72">
              <div className="h-[52px] border-b border-border px-3 py-2 text-xs font-semibold text-muted">Task</div>
              {data.milestones.some((m) => m.dueDate) && <div className="flex h-[30px] items-center border-b border-border px-3 text-xs text-muted">Milestones</div>}
              {rows.map((r) => (
                <Link key={r._id} href={`/work-items/${r._id}`} className="flex items-center gap-2 border-b border-border/60 px-3 text-xs hover:bg-surface-2/60" style={{ height: ROW }}>
                  <span className="shrink-0 font-mono text-muted">{r.key}</span>
                  <span className="truncate">{r.title}</span>
                </Link>
              ))}
            </div>
            <div className="min-w-0 flex-1 overflow-x-auto" onPointerMove={moveDrag} onPointerUp={end} onPointerCancel={end}>
              <div className="relative" style={{ width: total }}>
                <div className="relative h-[26px] border-b border-border">
                  {months.map((m) => (
                    <div key={m.left} className="absolute top-0 h-full truncate border-l border-border px-1.5 pt-1 text-[11px] font-semibold" style={{ left: m.left, width: m.width }}>
                      {m.label}
                    </div>
                  ))}
                </div>
                <div className="relative h-[26px] border-b border-border">
                  {Array.from({ length: days }, (_, i) => {
                    const t = start + i * DAY;
                    const d = new Date(t);
                    const show = zoom === "day" || (zoom === "week" && d.getUTCDay() === 1) || (zoom === "month" && d.getUTCDate() === 1);
                    return show ? (
                      <div key={i} className={cn("absolute top-0 h-full border-l border-border/60 pt-1 text-center text-[10px] text-muted", (d.getUTCDay() === 0 || d.getUTCDay() === 6) && zoom === "day" && "bg-surface-2/60")} style={{ left: x(t), width: zoom === "day" ? width : undefined, paddingLeft: zoom === "day" ? 0 : 3 }}>
                        {zoom === "day" ? d.getUTCDate() : `${d.getUTCDate()}/${d.getUTCMonth() + 1}`}
                      </div>
                    ) : null;
                  })}
                </div>

                <div className="pointer-events-none absolute bottom-0 top-[52px] z-10 w-px bg-accent" style={{ left: x(today) + width / 2 }} title="Today" />

                {data.milestones.some((m) => m.dueDate) && (
                  <div className="relative h-[30px] border-b border-border">
                    {data.milestones
                      .filter((m) => m.dueDate)
                      .map((m) => (
                        <div key={m._id} className="absolute top-1/2 -translate-y-1/2" style={{ left: x(utc(m.dueDate!)) + width / 2 - 6 }} title={`${m.name} · ${formatDate(m.dueDate)} · ${m.status}`}>
                          <div className={cn("size-3 rotate-45", m.status === "completed" ? "bg-emerald-500" : "bg-foreground")} />
                        </div>
                      ))}
                  </div>
                )}

                <div className="relative">
                  {rows.map((r, i) => (
                    <div key={r._id} className={cn("border-b border-border/60", i % 2 === 1 && "bg-surface-2/25")} style={{ height: ROW }} />
                  ))}
                  <svg className="pointer-events-none absolute inset-0" width={total} height={rows.length * ROW}>
                    {data.dependencies.map((d) => {
                      const from = index.get(d.dependsOnWorkItemId);
                      const to = index.get(d.workItemId);
                      if (from === undefined || to === undefined) return null;
                      const a = shifted(rows[from]!);
                      const b = shifted(rows[to]!);
                      const x1 = x(a.e) + width;
                      const y1 = from * ROW + ROW / 2;
                      const x2 = x(b.s);
                      const y2 = to * ROW + ROW / 2;
                      const late = x2 < x1;
                      return <path key={`${d.dependsOnWorkItemId}-${d.workItemId}`} d={`M${x1},${y1} C${x1 + 14},${y1} ${x2 - 14},${y2} ${x2},${y2}`} fill="none" stroke={late ? "var(--color-danger, #dc2626)" : "currentColor"} className={late ? "" : "text-muted"} strokeWidth={1.3} markerEnd="url(#arrow)" />;
                    })}
                    <defs>
                      <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                        <path d="M0,0 L8,4 L0,8 z" fill="currentColor" className="text-muted" />
                      </marker>
                    </defs>
                  </svg>
                  {rows.map((r, i) => {
                    const { s, e } = shifted(r);
                    const left = x(s);
                    const w = Math.max(width, x(e) - x(s) + width);
                    const active = drag?.id === r._id;
                    return (
                      <div
                        key={r._id}
                        className={cn(
                          "group absolute flex items-center overflow-hidden rounded-md text-[10.5px] font-medium text-white shadow-xs select-none",
                          COLORS[r.status] ?? "bg-slate-400 dark:bg-slate-500",
                          critical.has(r._id) && "ring-2 ring-danger ring-offset-1 ring-offset-surface",
                          !readOnly && "cursor-grab",
                          active && "cursor-grabbing opacity-90 shadow-lg"
                        )}
                        style={{ left, width: w, top: i * ROW + 7, height: ROW - 14 }}
                        title={`${r.key} ${r.title}\n${formatDate(iso(s))} – ${formatDate(iso(e))} · ${r.status}`}
                        onPointerDown={(ev) => begin(ev, r._id, "move")}
                      >
                        {!readOnly && <span className="absolute inset-y-0 left-0 w-2 cursor-ew-resize hover:bg-black/20" onPointerDown={(ev) => begin(ev, r._id, "start")} />}
                        <span className="truncate px-2.5">{w > 60 ? r.title : ""}</span>
                        {!readOnly && <span className="absolute inset-y-0 right-0 w-2 cursor-ew-resize hover:bg-black/20" onPointerDown={(ev) => begin(ev, r._id, "end")} />}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </Card>
      )}

      {unscheduled.length > 0 && (
        <Card className="p-4">
          <div className="mb-2 text-xs font-semibold text-muted">Not scheduled ({unscheduled.length}): add dates to place them on the timeline</div>
          <div className="flex flex-wrap gap-1.5">
            {unscheduled.slice(0, 40).map((u) => (
              <Link key={u._id} href={`/work-items/${u._id}`} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs hover:text-accent">
                <span className="font-mono text-muted">{u.key}</span> {u.title}
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
