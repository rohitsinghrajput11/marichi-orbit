"use client";

import Link from "next/link";
import { useState } from "react";
import type { Paged } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { Ref } from "@/lib/types";
import { refName } from "@/lib/types";
import { Badge, Button, Card, Empty, ErrorText, Spinner, formatDateTime, labelize } from "@/components/ui";

type Activity = {
  _id: string;
  kind: "change" | "comment" | "event";
  at: string;
  actor?: Ref | null;
  action?: string;
  changes?: { field: string; oldValue: unknown; newValue: unknown }[];
  content?: string;
  visibility?: string;
  entityType?: string;
  workItem?: { _id: string; key: string; title: string };
};

const LIMIT = 20;

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.length ? value.map(show).join(", ") : "—";
  if (typeof value === "object") return "updated";
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}T/.test(text) ? text.slice(0, 10) : text.length > 60 ? `${text.slice(0, 60)}…` : text;
}

function ActivityRow({ item }: { item: Activity }) {
  const target = item.workItem && (
    <Link href={`/work-items/${item.workItem._id}`} className="font-mono text-xs text-accent hover:underline">
      {item.workItem.key}
    </Link>
  );
  return (
    <li className="flex gap-3 px-4 py-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-medium">{refName(item.actor).slice(0, 1)}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <span className="font-medium">{item.actor ? refName(item.actor) : "System"}</span>
          {item.kind === "comment" && <span className="text-muted">commented on</span>}
          {item.kind === "change" && <span className="text-muted">{item.action === "updated" ? "updated" : labelize(item.action ?? "updated").toLowerCase()}</span>}
          {item.kind === "event" && (
            <span className="text-muted">
              {labelize(item.action ?? "").toLowerCase()} · {item.entityType}
            </span>
          )}
          {target}
          {item.workItem && <span className="min-w-0 truncate text-muted">{item.workItem.title}</span>}
          {item.kind === "comment" && item.visibility === "internal" && <Badge>internal</Badge>}
        </div>
        {item.kind === "comment" && <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm">{item.content}</p>}
        {item.kind === "change" && !!item.changes?.length && (
          <ul className="mt-1 space-y-0.5 text-xs text-muted">
            {item.changes.slice(0, 4).map((c) => (
              <li key={c.field}>
                {labelize(c.field)}: {show(c.oldValue)} → <span className="text-foreground">{show(c.newValue)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-1 text-xs text-muted">{formatDateTime(item.at)}</div>
      </div>
    </li>
  );
}

function ActivityPage({ projectId, page, last, onMore }: { projectId: string; page: number; last: boolean; onMore: () => void }) {
  const { data, error, loading } = useApi<Paged<Activity>>(`/projects/${projectId}/activity`, { page, limit: LIMIT });
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorText error={error} />;
  if (!data) return null;
  if (page === 1 && data.items.length === 0) return <Empty text="No activity yet." />;
  return (
    <>
      <ul className="divide-y">
        {data.items.map((item) => (
          <ActivityRow key={`${item.kind}-${item._id}`} item={item} />
        ))}
      </ul>
      {last && page * LIMIT < data.total && (
        <div className="border-t px-4 py-2.5 text-center">
          <Button size="sm" variant="ghost" onClick={onMore}>
            Load more
          </Button>
        </div>
      )}
    </>
  );
}

export function ActivityFeed({ projectId }: { projectId: string }) {
  const [pages, setPages] = useState(1);
  return (
    <Card>
      <div className="border-b px-4 py-3 font-medium">Recent activity</div>
      {Array.from({ length: pages }, (_, i) => (
        <ActivityPage key={i} projectId={projectId} page={i + 1} last={i + 1 === pages} onMore={() => setPages(pages + 1)} />
      ))}
    </Card>
  );
}
