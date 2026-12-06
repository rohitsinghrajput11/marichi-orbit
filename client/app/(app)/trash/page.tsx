"use client";

import { Bell, FileText, FolderArchive, ListTodo, MessageSquare, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Card, Empty, ErrorText, PageHeader, Select, Spinner, Tabs, formatDateTime } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";

type Trash = {
  workItems: { _id: string; key: string; title: string; type: string; project?: string; at: string; children: number }[];
  comments: { _id: string; text: string; project?: string; workItem?: string; author?: string; deletedBy?: string; at: string }[];
  files: { _id: string; fileName: string; size: number; version: number; project?: string; workItem?: string; uploadedBy?: string; deletedBy?: string; at: string }[];
  projects: { _id: string; code: string; name: string; at: string }[];
};

type TrashedNotification = {
  _id: string;
  title: string;
  message?: string;
  type: string;
  deletedAt: string;
};

function Row({ icon: Icon, title, sub, onRestore, busy }: { icon: typeof FileText; title: string; sub: string; onRestore: () => void; busy: boolean }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Icon className="size-4 shrink-0 text-muted" />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{title}</div>
        <div className="truncate text-xs text-muted">{sub}</div>
      </div>
      <Button size="sm" variant="secondary" disabled={busy} onClick={onRestore}>
        <RotateCcw className="size-3.5" /> Restore
      </Button>
    </div>
  );
}

export default function TrashPage() {
  const [days, setDays] = useState("90");
  const [tab, setTab] = useState("tasks");
  const { data, error, loading, reload } = useApi<Trash>("/trash", { days });
  const notifications = useApi<TrashedNotification[]>("/notifications/trash");
  const action = useAction();

  useEffect(() => {
    const handler = () => notifications.reload();
    window.addEventListener("notification-trashed", handler);
    return () => window.removeEventListener("notification-trashed", handler);
  }, [notifications.reload]);
  const [notice, setNotice] = useState<string | null>(null);

  const restore = (path: string, label: string) =>
    action.run(async () => {
      await api(path, { method: "POST" });
      setNotice(`${label} restored`);
      await reload();
    });

  const restoreNotification = (id: string) =>
    action.run(async () => {
      await api(`/notifications/${id}/restore`, { method: "POST" });
      setNotice("Notification restored");
      await notifications.reload();
    });

  const clearNotificationTrash = () =>
    action.run(async () => {
      if (!confirm("Permanently delete all trashed notifications? This cannot be undone.")) return;
      await api("/notifications/trash", { method: "DELETE" });
      setNotice("Notification trash cleared");
      await notifications.reload();
    });

  const tabs = [
    { value: "tasks", label: "Tasks", count: data?.workItems.length },
    { value: "comments", label: "Comments", count: data?.comments.length },
    { value: "files", label: "Files", count: data?.files.length },
    { value: "projects", label: "Archived projects", count: data?.projects.length },
    { value: "notifications", label: "Notifications", count: notifications.data?.length },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Trash"
        description="Archived tasks, deleted comments and deleted files you're allowed to manage. Restore anything that was removed by mistake."
        actions={
          tab !== "notifications"
            ? <Select value={days} onChange={(e) => setDays(e.target.value)} options={["30", "90", "365"].map((d) => ({ value: d, label: `Last ${d} days` }))} className="w-36" />
            : notifications.data?.length
              ? <Button variant="ghost" className="text-danger text-sm" disabled={action.busy} onClick={clearNotificationTrash}><Trash2 className="size-4" /> Clear all</Button>
              : null
        }
      />
      <ErrorText error={error ?? action.error ?? notifications.error} />
      {notice && <div className="rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-xs font-medium">{notice}</div>}
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {loading && !data ? (
        <Spinner />
      ) : !data ? null : (
        <Card className="divide-y divide-border">
          {tab === "tasks" &&
            (data.workItems.length ? (
              data.workItems.map((w) => (
                <Row key={w._id} icon={ListTodo} title={`${w.key} · ${w.title}`} sub={`${w.project ?? ""} · archived ${formatDateTime(w.at)}${w.children ? ` · with ${w.children} sub-item${w.children === 1 ? "" : "s"}` : ""}`} busy={action.busy} onRestore={() => restore(`/work-items/${w._id}/restore`, w.key)} />
              ))
            ) : (
              <Empty text="No archived tasks." />
            ))}
          {tab === "comments" &&
            (data.comments.length ? (
              data.comments.map((c) => (
                <Row key={c._id} icon={MessageSquare} title={`"${c.text}"`} sub={`${c.author ?? "Someone"} on ${c.workItem ?? c.project ?? ""} · deleted ${c.deletedBy ? `by ${c.deletedBy} ` : ""}${formatDateTime(c.at)}`} busy={action.busy} onRestore={() => restore(`/trash/comments/${c._id}/restore`, "Comment")} />
              ))
            ) : (
              <Empty text="No deleted comments." />
            ))}
          {tab === "files" &&
            (data.files.length ? (
              data.files.map((f) => (
                <Row key={f._id} icon={FileText} title={`${f.fileName}${f.version > 1 ? ` (v${f.version})` : ""}`} sub={`${Math.max(1, Math.round(f.size / 1024))} KB · ${f.workItem ?? f.project ?? ""} · deleted ${f.deletedBy ? `by ${f.deletedBy} ` : ""}${formatDateTime(f.at)}`} busy={action.busy} onRestore={() => restore(`/trash/attachments/${f._id}/restore`, f.fileName)} />
              ))
            ) : (
              <Empty text="No deleted files." />
            ))}
          {tab === "projects" &&
            (data.projects.length ? (
              data.projects.map((p) => <Row key={p._id} icon={FolderArchive} title={`${p.code} · ${p.name}`} sub={`archived · last change ${formatDateTime(p.at)}`} busy={action.busy} onRestore={() => restore(`/projects/${p._id}/unarchive`, p.code)} />)
            ) : (
              <Empty text="No archived projects you can restore." />
            ))}
          {tab === "notifications" &&
            (notifications.loading && !notifications.data ? (
              <div className="p-4"><Spinner /></div>
            ) : notifications.data?.length ? (
              notifications.data.map((n) => (
                <div key={n._id} className="flex items-center gap-3 px-4 py-3">
                  <Bell className="size-4 shrink-0 text-muted" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{n.title}</div>
                    <div className="truncate text-xs text-muted">
                      {n.message ? `${n.message} · ` : ""}deleted {formatDateTime(n.deletedAt)}
                    </div>
                  </div>
                  <Button size="sm" variant="secondary" disabled={action.busy} onClick={() => restoreNotification(n._id)}>
                    <RotateCcw className="size-3.5" /> Restore
                  </Button>
                </div>
              ))
            ) : (
              <Empty text="No deleted notifications." />
            ))}
        </Card>
      )}
    </div>
  );
}
