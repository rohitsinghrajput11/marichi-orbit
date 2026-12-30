"use client";

import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Modal, PageHeader, Spinner, cn, formatDateTime } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";
import type { Notification } from "@/lib/types";

const LIMIT = 25;

function linkFor(n: Notification) {
  const type = (n.entityType ?? "").toLowerCase().replace(/_/g, "");
  if (type === "workitem" && n.entityId) return `/work-items/${n.entityId}`;
  if (type === "project" && n.entityId) return `/projects/${n.entityId}`;
  if (type === "timesheet") return "/timesheets";
  if (type === "leave") return "/leave";
  if (n.projectId) return `/projects/${n.projectId}`;
  return null;
}

export default function NotificationsPage() {
  const [page, setPage] = useState(1);
  const [unread, setUnread] = useState(false);
  const { data, error, loading, reload, setData } = useApi<Paged<Notification> & { unread?: number }>("/notifications", { page, limit: LIMIT, unread: unread || undefined });
  const action = useAction();
  const leaveAction = useAction();
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;
  const [declineTarget, setDeclineTarget] = useState<{ leaveId: string; notifId: string } | null>(null);
  const [declineNote, setDeclineNote] = useState("");

  const markRead = (n: Notification) => {
    if (n.isRead || !data) return;
    setData({ ...data, items: data.items.map((i) => (i._id === n._id ? { ...i, isRead: true } : i)), unread: Math.max(0, (data.unread ?? 1) - 1) });
    api(`/notifications/${n._id}/read`, { method: "POST" }).catch(() => { });
    window.dispatchEvent(new CustomEvent("notification-read"));
  };

  const markAll = () =>
    action.run(async () => {
      await api("/notifications/read-all", { method: "POST" });
      await reload();
      window.dispatchEvent(new CustomEvent("notification-read"));
    });

  const deleteNotification = (n: Notification) =>
    action.run(async () => {
      await api(`/notifications/${n._id}`, { method: "DELETE" });
      await reload();
      window.dispatchEvent(new CustomEvent("notification-trashed"));
    });

  const handleLeaveDecision = (leaveId: string, decision: "approved" | "rejected", notifId: string) => {
    if (decision === "rejected") {
      setDeclineNote("");
      setDeclineTarget({ leaveId, notifId });
      return;
    }
    leaveAction.run(async () => {
      await api(`/leave/${leaveId}/decision`, { body: { decision } });
      await api(`/notifications/${notifId}/read`, { method: "POST" });
      await reload();
    });
  };

  const submitDecline = () => {
    if (!declineTarget) return;
    const { leaveId, notifId } = declineTarget;
    setDeclineTarget(null);
    leaveAction.run(async () => {
      await api(`/leave/${leaveId}/decision`, { body: { decision: "rejected", note: declineNote.trim() || undefined } });
      await api(`/notifications/${notifId}/read`, { method: "POST" });
      await reload();
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inbox"
        description={data?.unread !== undefined ? `${data.unread} unread updates waiting for your review` : undefined}
        actions={
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer select-none items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground shadow-xs hover:bg-surface-2 transition-colors">
              <input
                type="checkbox"
                checked={unread}
                onChange={(e) => {
                  setUnread(e.target.checked);
                  setPage(1);
                }}
                className="rounded"
              />
              <span>Unread only</span>
            </label>
            <Button variant="secondary" size="sm" onClick={markAll} disabled={action.busy || data?.unread === 0}>
              Mark all as read
            </Button>
          </div>
        }
      />
      <ErrorText error={error ?? action.error ?? leaveAction.error} />
      {loading && !data ? (
        <Spinner />
      ) : !data?.items.length ? (
        <Card className="p-12 text-center">
          <Empty text={unread ? "You're all caught up! No unread notifications." : "Your inbox is completely clear."} />
        </Card>
      ) : (
        <Card className="overflow-hidden divide-y divide-border">
          {data.items.map((n) => {
            const href = linkFor(n);
            const isLeaveRequest = n.type === "leave_requested" && n.entityId;
            const body = (
              <>
                <div className={cn("text-[13.5px] truncate", !n.isRead ? "font-semibold text-foreground" : "text-foreground/80")}>{n.title}</div>
                {n.message && <div className="text-xs truncate text-muted mt-0.5">{n.message}</div>}
                <div className="mt-1.5 flex items-center gap-2 text-xs text-muted">
                  <Badge tone="gray">{n.type}</Badge>
                  <span className="text-[11px] tabular-nums">{formatDateTime(n.createdAt)}</span>
                </div>
              </>
            );
            return (
              <div key={n._id} className={cn("flex items-start gap-3.5 px-5 py-3.5 transition-colors hover:bg-surface-2/60", !n.isRead && "bg-accent/[0.04]")}>
                <span className={cn("mt-2 size-2 shrink-0 rounded-full", n.isRead ? "bg-transparent" : "bg-accent")} />
                {href ? (
                  <Link href={href} className="min-w-0 flex-1 hover:text-accent transition-colors" onClick={() => markRead(n)}>
                    {body}
                  </Link>
                ) : (
                  <div className="min-w-0 flex-1">{body}</div>
                )}
                <div className="flex shrink-0 items-center gap-1">
                  {isLeaveRequest && (
                    <>
                      <Button size="sm" variant="accent" disabled={leaveAction.busy} onClick={() => handleLeaveDecision(n.entityId!, "approved", n._id)}>
                        Approve
                      </Button>
                      <Button size="sm" variant="ghost" className="text-danger" disabled={leaveAction.busy} onClick={() => handleLeaveDecision(n.entityId!, "rejected", n._id)}>
                        Decline
                      </Button>
                    </>
                  )}
                  {!n.isRead && (
                    <Button size="sm" variant="ghost" onClick={() => markRead(n)}>
                      Mark read
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" className="text-muted hover:text-danger" disabled={action.busy} onClick={() => deleteNotification(n)} title="Delete">
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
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

      {declineTarget && (
        <Modal open onClose={() => setDeclineTarget(null)} title="Decline leave request">
          <div className="space-y-4">
            <p className="text-sm text-muted">Optionally provide a reason for declining:</p>
            <textarea
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/40 resize-none"
              rows={3}
              placeholder="Reason (optional)…"
              value={declineNote}
              onChange={(e) => setDeclineNote(e.target.value)}
              autoFocus
            />
            <ErrorText error={leaveAction.error} />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setDeclineTarget(null)}>Cancel</Button>
              <Button variant="ghost" className="text-danger" disabled={leaveAction.busy} onClick={submitDecline}>
                {leaveAction.busy ? "Declining…" : "Decline leave"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
