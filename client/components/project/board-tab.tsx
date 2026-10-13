"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Card, Empty, ErrorText, Select, Spinner, cn, formatDate, labelize } from "@/components/ui";
import { api } from "@/lib/api";
import { refName, type Project, type Sprint, type WorkItem } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";
import { ProgressBar } from "./overview-tab";
import { ITEM_TRANSITIONS } from "./work-items-tab";

const COLUMNS = ["todo", "in_progress", "in_review", "blocked", "done"];

type Board = {
  sprint: Sprint;
  columns: Record<string, WorkItem[]>;
  progress: { total: number; done: number; count: number; percent: number };
};

export function BoardTab({ project }: { project: Project }) {
  const sprints = useApi<Sprint[]>(`/projects/${project._id}/sprints`);
  const [picked, setPicked] = useState("");

  if (sprints.loading) return <Spinner />;
  if (sprints.error) return <ErrorText error={sprints.error} />;
  const list = sprints.data ?? [];
  if (list.length === 0) return <Empty text="No sprints yet. Create one in the Sprints tab." />;

  const fallback = list.find((s) => s.status === "active") ?? list.find((s) => s.status === "planned") ?? list[list.length - 1];
  const sprintId = picked || fallback._id;

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <Select className="w-72" value={sprintId} onChange={(e) => setPicked(e.target.value)} options={list.map((s) => ({ value: s._id, label: `${s.name} (${labelize(s.status)})` }))} />
      </div>
      <SprintBoard key={sprintId} sprintId={sprintId} />
    </div>
  );
}

function SprintBoard({ sprintId }: { sprintId: string }) {
  const { data, error, loading, reload } = useApi<Board>(`/sprints/${sprintId}/board`);
  const { busy, error: moveError, run } = useAction();

  const move = (item: WorkItem, status: string) => {
    let blockedReason: string | undefined;
    if (status === "blocked") {
      const reason = prompt(`Why is ${item.key} blocked?`);
      if (!reason) return;
      blockedReason = reason;
    }
    run(async () => {
      await api(`/work-items/${item._id}`, { method: "PATCH", body: { status, blockedReason } });
      await reload();
    });
  };

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorText error={error} />;
  if (!data) return null;

  const extra = Object.keys(data.columns).filter((c) => !COLUMNS.includes(c) && data.columns[c].length);

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-medium">{data.sprint.name}</span>
            <span className="ml-2 text-xs text-muted">
              {formatDate(data.sprint.startDate)} – {formatDate(data.sprint.endDate)}
            </span>
          </div>
          <span className="text-muted tabular-nums">
            {data.progress.done} / {data.progress.total} pts · {data.progress.count} items · {data.progress.percent}%
          </span>
        </div>
        <ProgressBar percent={data.progress.percent} />
        {data.sprint.goal && <p className="mt-2 text-muted">Goal: {data.sprint.goal}</p>}
      </Card>
      <ErrorText error={moveError} />

      <div className="grid gap-3 overflow-x-auto pb-2" style={{ gridTemplateColumns: `repeat(${COLUMNS.length + extra.length}, minmax(220px, 1fr))` }}>
        {[...COLUMNS, ...extra].map((col) => {
          const items = data.columns[col] ?? [];
          return (
            <div key={col} className="flex flex-col rounded-lg bg-surface-2/60 p-2">
              <div className="mb-2 flex items-center justify-between px-1">
                <Badge>{col}</Badge>
                <span className="text-xs text-muted tabular-nums">{items.length}</span>
              </div>
              <div className="flex flex-1 flex-col gap-2">
                {items.map((item) => (
                  <Card key={item._id} className={cn("p-3", busy && "opacity-70")}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted">
                      <span className="font-mono">{item.key}</span>
                      <span>{labelize(item.type)}</span>
                    </div>
                    <Link href={`/work-items/${item._id}`} className="mb-2 block font-medium hover:text-primary">
                      {item.title}
                    </Link>
                    <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
                      {item.priority && <Badge>{item.priority}</Badge>}
                      {item.storyPoints !== undefined && <span className="rounded bg-surface-2 px-1.5 py-0.5">{item.storyPoints} pts</span>}
                      <span className="text-muted">{refName(item.assigneeId) === "—" ? "Unassigned" : refName(item.assigneeId)}</span>
                    </div>
                    <select
                      className="h-7 w-full cursor-pointer rounded border bg-surface px-1.5 text-xs"
                      value={item.status}
                      disabled={busy}
                      onChange={(e) => move(item, e.target.value)}
                    >
                      <option value={item.status}>{labelize(item.status)}</option>
                      {(ITEM_TRANSITIONS[item.status] ?? []).map((s) => (
                        <option key={s} value={s}>
                          Move to {labelize(s)}
                        </option>
                      ))}
                    </select>
                  </Card>
                ))}
                {items.length === 0 && <div className="px-1 py-6 text-center text-xs text-muted">Empty</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
