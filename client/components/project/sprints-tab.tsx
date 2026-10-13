"use client";

import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, Select, Spinner, Stat, Table, Td, Textarea, formatDate, labelize } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import type { Project, Sprint, WorkItem } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";
import { ProgressBar } from "./overview-tab";

type Velocity = { sprints: { id: string; name: string; committed: number; completed: number }[]; averageVelocity: number };
type Burndown = { committedPoints: number; days: { date: string; remaining: number; ideal: number }[] };

export function SprintsTab({ project }: { project: Project }) {
  const { data, error, loading, reload } = useApi<Sprint[]>(`/projects/${project._id}/sprints`);
  const velocity = useApi<Velocity>(`/projects/${project._id}/velocity`);
  const [creating, setCreating] = useState(false);
  const [closing, setClosing] = useState<Sprint | null>(null);
  const [planning, setPlanning] = useState<Sprint | null>(null);
  const [burndownId, setBurndownId] = useState("");
  const action = useAction();

  const sprints = data ?? [];
  const chartId = burndownId || sprints.find((s) => s.status === "active")?._id || sprints.filter((s) => s.status === "completed").pop()?._id || "";

  const refresh = () => {
    reload();
    velocity.reload();
  };

  const start = (sprint: Sprint) =>
    action.run(async () => {
      await api(`/sprints/${sprint._id}/start`, { method: "POST" });
      refresh();
    });

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Sprints</h2>
        <Button onClick={() => setCreating(true)}>New sprint</Button>
      </div>
      <ErrorText error={action.error ?? error} />

      {loading && !data ? (
        <Spinner />
      ) : (
        <Table head={["Sprint", "Dates", "Status", "Points", "Items", ""]} empty={sprints.length === 0}>
          {sprints.map((s) => {
            const points = s.points ?? { total: 0, done: 0, count: 0 };
            return (
              <tr key={s._id}>
                <Td>
                  <div className="font-medium">{s.name}</div>
                  {s.goal && <div className="text-xs text-muted">{s.goal}</div>}
                </Td>
                <Td className="whitespace-nowrap text-muted">
                  {formatDate(s.startDate)} – {formatDate(s.endDate)}
                </Td>
                <Td>
                  <Badge>{s.status}</Badge>
                </Td>
                <Td className="min-w-36">
                  <div className="mb-1 text-xs tabular-nums">
                    {points.done} / {points.total}
                  </div>
                  <ProgressBar percent={points.total ? (points.done / points.total) * 100 : 0} />
                </Td>
                <Td className="tabular-nums">{points.count}</Td>
                <Td>
                  <div className="flex justify-end gap-1.5">
                    {s.status !== "completed" && (
                      <Button size="sm" variant="secondary" onClick={() => setPlanning(s)}>
                        Add items
                      </Button>
                    )}
                    {s.status === "planned" && (
                      <Button size="sm" onClick={() => start(s)} disabled={action.busy}>
                        Start
                      </Button>
                    )}
                    {s.status === "active" && (
                      <Button size="sm" onClick={() => setClosing(s)}>
                        Close
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setBurndownId(s._id)}>
                      Burndown
                    </Button>
                  </div>
                </Td>
              </tr>
            );
          })}
        </Table>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-medium">Burndown</h3>
            {sprints.length > 0 && <Select className="w-52" value={chartId} onChange={(e) => setBurndownId(e.target.value)} options={sprints.map((s) => ({ value: s._id, label: s.name }))} placeholder="Pick a sprint" />}
          </div>
          {chartId ? <BurndownChart key={chartId} sprintId={chartId} /> : <Empty text="Start a sprint to see its burndown" />}
        </Card>

        <Card className="p-4">
          <h3 className="mb-3 font-medium">Velocity</h3>
          {velocity.loading ? (
            <Spinner />
          ) : velocity.data && velocity.data.sprints.length > 0 ? (
            <>
              <div className="mb-4 grid grid-cols-2 gap-3">
                <Stat label="Average (last 6)" value={velocity.data.averageVelocity} sub="points per sprint" />
                <Stat label="Completed sprints" value={velocity.data.sprints.length} />
              </div>
              <VelocityBars sprints={velocity.data.sprints.slice(-8)} />
            </>
          ) : (
            <Empty text="Close a sprint to start tracking velocity" />
          )}
        </Card>
      </div>

      {creating && (
        <SprintModal
          project={project}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            refresh();
          }}
        />
      )}
      {closing && (
        <CloseModal
          sprint={closing}
          planned={sprints.filter((s) => s.status === "planned")}
          onClose={() => setClosing(null)}
          onDone={() => {
            setClosing(null);
            refresh();
          }}
        />
      )}
      {planning && (
        <AddItemsModal
          project={project}
          sprint={planning}
          onClose={() => setPlanning(null)}
          onDone={() => {
            setPlanning(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function VelocityBars({ sprints }: { sprints: Velocity["sprints"] }) {
  const max = Math.max(1, ...sprints.flatMap((s) => [s.committed, s.completed]));
  return (
    <div className="space-y-2">
      {sprints.map((s) => (
        <div key={s.id} className="grid grid-cols-[7rem_1fr_4rem] items-center gap-2 text-xs">
          <span className="truncate text-muted">{s.name}</span>
          <div className="space-y-0.5">
            <div className="h-1.5 rounded-full bg-muted/30" style={{ width: `${(s.committed / max) * 100}%` }} />
            <div className="h-1.5 rounded-full bg-primary" style={{ width: `${(s.completed / max) * 100}%` }} />
          </div>
          <span className="text-right tabular-nums">
            {s.completed}/{s.committed}
          </span>
        </div>
      ))}
      <div className="flex gap-4 pt-1 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-3 rounded bg-muted/30" /> Committed
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-3 rounded bg-primary" /> Completed
        </span>
      </div>
    </div>
  );
}

function BurndownChart({ sprintId }: { sprintId: string }) {
  const { data, error, loading } = useApi<Burndown>(`/sprints/${sprintId}/burndown`);
  if (loading) return <Spinner />;
  if (error) return <ErrorText error={error} />;
  if (!data || data.days.length === 0) return <Empty text="No burndown data yet" />;

  const width = 480;
  const height = 200;
  const pad = { top: 10, right: 10, bottom: 24, left: 32 };
  const max = Math.max(1, data.committedPoints, ...data.days.map((d) => d.remaining));
  const steps = Math.max(1, data.days.length - 1);
  const x = (i: number) => pad.left + (i / steps) * (width - pad.left - pad.right);
  const y = (v: number) => pad.top + (1 - v / max) * (height - pad.top - pad.bottom);
  const line = (key: "remaining" | "ideal") => data.days.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(" ");
  const last = data.days[data.days.length - 1];

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full text-muted" role="img" aria-label="Sprint burndown">
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={width - pad.right} y1={y(max * t)} y2={y(max * t)} stroke="currentColor" strokeOpacity={0.2} />
            <text x={pad.left - 6} y={y(max * t) + 3} textAnchor="end" fontSize="10" fill="currentColor">
              {Math.round(max * t)}
            </text>
          </g>
        ))}
        <text x={pad.left} y={height - 6} fontSize="10" fill="currentColor">
          {data.days[0].date.slice(5)}
        </text>
        <text x={width - pad.right} y={height - 6} fontSize="10" fill="currentColor" textAnchor="end">
          {last.date.slice(5)}
        </text>
        <path d={line("ideal")} fill="none" stroke="currentColor" strokeOpacity={0.6} strokeDasharray="4 4" strokeWidth={1.5} />
        <path d={line("remaining")} fill="none" className="stroke-primary" strokeWidth={2} />
        {data.days.map((d, i) => (
          <circle key={d.date} cx={x(i)} cy={y(d.remaining)} r={2.5} className="fill-primary">
            <title>{`${d.date}: ${d.remaining} remaining (ideal ${d.ideal})`}</title>
          </circle>
        ))}
      </svg>
      <div className="mt-1 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-primary" /> Remaining ({last.remaining})
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t border-dashed border-current" /> Ideal
        </span>
        <span>Committed {data.committedPoints} pts</span>
      </div>
    </div>
  );
}

function SprintModal({ project, onClose, onSaved }: { project: Project; onClose: () => void; onSaved: () => void }) {
  const { busy, error, run } = useAction();
  const [form, setForm] = useState({ name: "", goal: "", startDate: "", endDate: "" });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api(`/projects/${project._id}/sprints`, { body: { ...form, goal: form.goal || undefined } });
      onSaved();
    });
  };

  return (
    <Modal open onClose={onClose} title="New sprint">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name">
          <Input value={form.name} onChange={set("name")} required autoFocus />
        </Field>
        <Field label="Goal">
          <Textarea value={form.goal} onChange={set("goal")} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Start">
            <Input type="date" value={form.startDate} onChange={set("startDate")} required />
          </Field>
          <Field label="End">
            <Input type="date" value={form.endDate} onChange={set("endDate")} required />
          </Field>
        </div>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? "Creating…" : "Create sprint"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function CloseModal({ sprint, planned, onClose, onDone }: { sprint: Sprint; planned: Sprint[]; onClose: () => void; onDone: () => void }) {
  const { busy, error, run } = useAction();
  const [rollover, setRollover] = useState("backlog");
  const [nextSprintId, setNextSprintId] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api(`/sprints/${sprint._id}/close`, { body: { rollover, nextSprintId: rollover === "next_sprint" ? nextSprintId : undefined } });
      onDone();
    });
  };

  return (
    <Modal open onClose={onClose} title={`Close ${sprint.name}`}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-muted">Unfinished items will be moved out of this sprint.</p>
        <Field label="Move unfinished items to">
          <Select
            value={rollover}
            onChange={(e) => setRollover(e.target.value)}
            options={[
              { value: "backlog", label: "Backlog" },
              { value: "next_sprint", label: "Another sprint" },
            ]}
          />
        </Field>
        {rollover === "next_sprint" && (
          <Field label="Next sprint">
            <Select value={nextSprintId} onChange={(e) => setNextSprintId(e.target.value)} required options={planned.map((s) => ({ value: s._id, label: s.name }))} placeholder={planned.length ? "Select sprint" : "No planned sprints"} />
          </Field>
        )}
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? "Closing…" : "Close sprint"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function AddItemsModal({ project, sprint, onClose, onDone }: { project: Project; sprint: Sprint; onClose: () => void; onDone: () => void }) {
  const { busy, error, run } = useAction();
  const [selected, setSelected] = useState<string[]>([]);
  const { data, loading, error: loadError } = useApi<Paged<WorkItem>>(`/projects/${project._id}/work-items`, {
    sprintId: "backlog",
    type: "user_story,feature,task,bug",
    status: "backlog,todo,in_progress,in_review,blocked",
    sort: "priority",
    limit: 100,
  });
  const items = data?.items ?? [];
  const toggle = (id: string) => setSelected(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
  const points = items.filter((i) => selected.includes(i._id)).reduce((s, i) => s + (i.storyPoints ?? 0), 0);

  const submit = () =>
    run(async () => {
      await api(`/sprints/${sprint._id}/items`, { body: { itemIds: selected } });
      onDone();
    });

  return (
    <Modal open onClose={onClose} title={`Add backlog items to ${sprint.name}`} wide>
      {loading ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Empty text="No unplanned backlog items" />
      ) : (
        <div className="max-h-96 divide-y overflow-y-auto rounded-md border">
          {items.map((item) => (
            <label key={item._id} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-surface-2/50">
              <input type="checkbox" checked={selected.includes(item._id)} onChange={() => toggle(item._id)} />
              <span className="font-mono text-xs text-muted">{item.key}</span>
              <span className="flex-1 truncate">{item.title}</span>
              <span className="text-xs text-muted">{labelize(item.type)}</span>
              {item.priority && <Badge>{item.priority}</Badge>}
              <span className="w-12 text-right text-xs tabular-nums">{item.storyPoints ?? 0} pts</span>
            </label>
          ))}
        </div>
      )}
      <div className="mt-4 space-y-3">
        <ErrorText error={error ?? loadError} />
        <div className="flex items-center justify-between">
          <span className="text-muted">
            {selected.length} selected · {points} pts
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={busy || selected.length === 0}>
              {busy ? "Adding…" : "Add to sprint"}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
