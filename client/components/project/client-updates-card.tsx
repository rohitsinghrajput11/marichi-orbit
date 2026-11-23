"use client";

import { Mail, Star } from "lucide-react";
import { useState } from "react";
import { Button, Card, ErrorText, Modal, formatDate, formatDateTime } from "@/components/ui";
import { api } from "@/lib/api";
import type { Project } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";

type FeedbackList = {
  average: number | null;
  count: number;
  items: { _id: string; rating: number; comment?: string; createdAt: string; userId?: { name: string }; milestoneId?: { name: string } }[];
};

export function Stars({ value, size = "size-3.5" }: { value: number; size?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`${size} ${n <= Math.round(value) ? "fill-amber-400 text-amber-400" : "text-border-strong"}`} />
      ))}
    </span>
  );
}

export function ClientUpdatesCard({ project }: { project: Project }) {
  const feedback = useApi<FeedbackList>(`/projects/${project._id}/feedback`);
  const [enabled, setEnabled] = useState(project.clientReports !== false);
  const [preview, setPreview] = useState<{ subject: string; body: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const action = useAction();

  const toggle = () =>
    action.run(async () => {
      await api(`/projects/${project._id}`, { method: "PATCH", body: { clientReports: !enabled } });
      setEnabled(!enabled);
    });

  const showPreview = () => action.run(async () => setPreview(await api(`/projects/${project._id}/client-report`)));

  const sendNow = () =>
    action.run(async () => {
      const res = await api<{ sent: number }>(`/projects/${project._id}/client-report/send`, { method: "POST" });
      setPreview(null);
      setNotice(`Sent to ${res.sent} client contact${res.sent === 1 ? "" : "s"}`);
    });

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-medium">Client updates</h3>
        {feedback.data?.average != null && (
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <Stars value={feedback.data.average} /> {feedback.data.average} from {feedback.data.count}
          </span>
        )}
      </div>

      <label className="flex cursor-pointer items-start gap-2.5">
        <input type="checkbox" className="mt-0.5" checked={enabled} disabled={action.busy} onChange={toggle} />
        <span>
          <span className="block text-sm font-medium">Weekly status email to the client</span>
          <span className="block text-xs text-muted">Every Monday: progress, work completed, upcoming milestones and items waiting for their review. Only shared tasks are included.</span>
        </span>
      </label>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" disabled={action.busy} onClick={showPreview}>
          <Mail className="size-3.5" /> Preview &amp; send now
        </Button>
      </div>
      {project.clientReportSentAt && <p className="mt-2 text-xs text-muted">Last sent {formatDateTime(project.clientReportSentAt)}</p>}
      {notice && <p className="mt-2 text-xs font-medium text-emerald-600 dark:text-emerald-300">{notice}</p>}
      <ErrorText error={action.error} />

      <div className="mt-4 border-t border-border pt-3">
        <div className="mb-2 text-xs font-medium text-muted">Client feedback</div>
        {!feedback.data?.items.length ? (
          <p className="text-xs text-muted">No ratings yet. Clients are asked to rate you when a milestone or the project is completed.</p>
        ) : (
          <div className="space-y-2.5">
            {feedback.data.items.slice(0, 5).map((f) => (
              <div key={f._id} className="text-xs">
                <div className="flex items-center gap-2">
                  <Stars value={f.rating} size="size-3" />
                  <span className="font-medium text-foreground">{f.userId?.name}</span>
                  <span className="text-muted">
                    {f.milestoneId?.name ? `${f.milestoneId.name} · ` : ""}
                    {formatDate(f.createdAt)}
                  </span>
                </div>
                {f.comment && <p className="mt-0.5 text-muted">&ldquo;{f.comment}&rdquo;</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={!!preview} onClose={() => setPreview(null)} title="Weekly client update" wide>
        {preview && (
          <div className="space-y-4">
            <div className="text-xs text-muted">
              Subject: <span className="font-medium text-foreground">{preview.subject}</span>
            </div>
            <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border bg-surface-2/60 p-4 font-sans text-sm">{preview.body}</pre>
            <ErrorText error={action.error} />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setPreview(null)}>
                Close
              </Button>
              <Button variant="accent" disabled={action.busy} onClick={sendNow}>
                {action.busy ? "Sending…" : "Send to client now"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}
