"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, PageHeader, Spinner, cn, formatDateTime } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";
import type { Notification } from "@/lib/types";

const LIMIT = 25;

function linkFor(n: Notification) {
  const type = (n.entityType ?? "").toLowerCase().replace(/_/g, "");
  if (type === "workitem" && n.entityId) return `/work-items/${n.entityId}`;
  if (type === "project" && n.entityId) return `/projects/${n.entityId}`;
  if (type === "timesheet") return "/timesheets";
  if (n.projectId) return `/projects/${n.projectId}`;
  return null;
}

export default function NotificationsPage() {
  const [page, setPage] = useState(1);
  const [unread, setUnread] = useState(false);
  const { data, error, loading, reload, setData } = useApi<Paged<Notification> & { unread?: number }>("/notifications", { page, limit: LIMIT, unread: unread || undefined });
  const action = useAction();
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  const markRead = (n: Notification) => {
    if (n.isRead || !data) return;
    setData({ ...data, items: data.items.map((i) => (i._id === n._id ? { ...i, isRead: true } : i)), unread: Math.max(0, (data.unread ?? 1) - 1) });
    api(`/notifications/${n._id}/read`, { method: "POST" }).catch(() => {});
  };

  const markAll = () =>
    action.run(async () => {
      await api("/notifications/read-all", { method: "POST" });
      await reload();
    });

  return (
    <div>
      <PageHeader
        title="Notifications"
        description={data?.unread !== undefined ? `${data.unread} unread` : undefined}
        actions={
          <>
            <label className="flex items-center gap-2 px-2">
              <input
                type="checkbox"
                checked={unread}
                onChange={(e) => {
                  setUnread(e.target.checked);
                  setPage(1);
                }}
              />
              Unread only
            </label>
            <Button variant="secondary" onClick={markAll} disabled={action.busy || data?.unread === 0}>
              Mark all read
            </Button>
          </>
        }
      />
      <ErrorText error={error ?? action.error} />
      {loading && !data ? (
        <Spinner />
      ) : !data?.items.length ? (
        <Card>
          <Empty text={unread ? "You're all caught up" : "No notifications yet"} />
        </Card>
      ) : (
        <Card className="divide-y">
          {data.items.map((n) => {
            const href = linkFor(n);
            const body = (
              <>
                <div className={cn("truncate", !n.isRead && "font-medium")}>{n.title}</div>
                {n.message && <div className="truncate text-muted">{n.message}</div>}
                <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                  <Badge tone="gray">{n.type}</Badge>
                  {formatDateTime(n.createdAt)}
                </div>
              </>
            );
            return (
              <div key={n._id} className={cn("flex items-start gap-3 px-4 py-3", !n.isRead && "bg-primary/5")}>
                <span className={cn("mt-2 h-2 w-2 shrink-0 rounded-full", n.isRead ? "bg-transparent" : "bg-primary")} />
                {href ? (
                  <Link href={href} className="min-w-0 flex-1 hover:underline" onClick={() => markRead(n)}>
                    {body}
                  </Link>
                ) : (
                  <div className="min-w-0 flex-1">{body}</div>
                )}
                {!n.isRead && (
                  <Button size="sm" variant="ghost" onClick={() => markRead(n)}>
                    Mark read
                  </Button>
                )}
              </div>
            );
          })}
        </Card>
      )}
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2">
          <span className="text-muted">
            Page {page} of {pages}
          </span>
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
