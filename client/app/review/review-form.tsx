"use client";

import { CheckCircle2, FileText, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { AuthCard } from "@/components/auth-card";
import { Button, ErrorText, Field, Spinner, Textarea, formatDate } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";

type Review = {
  reviewer: string;
  project: { code: string; name: string };
  deliverable: { key: string; title: string; description?: string; dueDate?: string; status: string };
  note?: string;
  attachments: { fileName: string; size: number }[];
  pending: boolean;
  decision?: string;
};

export function ReviewForm() {
  const token = useSearchParams().get("token") ?? "";
  const { data, error, loading } = useApi<Review>(token ? `/public/review/${encodeURIComponent(token)}` : null);
  const [mode, setMode] = useState<"accept" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const action = useAction();

  const decide = (decision: "accepted" | "rejected") =>
    action.run(async () => {
      await api(`/public/review/${encodeURIComponent(token)}`, { body: { decision, reason: reason || undefined } });
      setDone(decision);
    });

  if (!token || error) {
    return (
      <AuthCard title="Link not valid" subtitle={error ?? "This review link is missing its token."}>
        <p className="mb-4 text-sm text-muted">Review links work for 14 days and only once. You can still review from your client portal.</p>
        <Link href="/login" className="text-accent">
          Sign in to the portal
        </Link>
      </AuthCard>
    );
  }
  if (loading || !data) {
    return (
      <AuthCard title="Loading review…">
        <Spinner />
      </AuthCard>
    );
  }
  if (done) {
    return (
      <AuthCard title={done === "accepted" ? "Approved — thank you!" : "Feedback sent"} subtitle={done === "accepted" ? `${data.deliverable.title} is marked as accepted. The team has been told.` : "The team has your comments and will send an updated version."}>
        <Link href="/login" className="text-accent">
          Open your client portal
        </Link>
      </AuthCard>
    );
  }

  const d = data.deliverable;
  return (
    <AuthCard title={d.title} subtitle={`${data.project.code} · ${data.project.name}`}>
      <div className="space-y-4">
        <div className="space-y-1 text-xs text-muted">
          <div>
            Reviewer: <span className="font-medium text-foreground">{data.reviewer}</span>
          </div>
          {d.dueDate && <div>Due: {formatDate(d.dueDate)}</div>}
        </div>
        {d.description && <p className="whitespace-pre-wrap text-sm">{d.description}</p>}
        {data.note && (
          <div className="rounded-xl border border-border bg-surface-2/60 p-3 text-sm">
            <div className="mb-1 text-xs font-semibold text-muted">Note from the team</div>
            <p className="whitespace-pre-wrap">{data.note}</p>
          </div>
        )}
        {data.attachments.length > 0 && (
          <div className="space-y-1">
            <div className="text-xs font-semibold text-muted">Files (open them in your portal)</div>
            {data.attachments.map((a) => (
              <div key={a.fileName} className="flex items-center gap-2 text-sm">
                <FileText className="size-4 text-muted" /> {a.fileName}
              </div>
            ))}
          </div>
        )}

        {!data.pending ? (
          <p className="rounded-xl bg-surface-2 px-3 py-2 text-sm">This deliverable has already been reviewed{data.decision && data.decision !== "pending" ? ` (${data.decision})` : ""}.</p>
        ) : mode === "reject" ? (
          <div className="space-y-3">
            <Field label="What needs to change?">
              <Textarea rows={4} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus placeholder="Tell the team what to fix…" />
            </Field>
            <ErrorText error={action.error} />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setMode(null)}>
                Back
              </Button>
              <Button variant="danger" disabled={action.busy || !reason.trim()} onClick={() => decide("rejected")}>
                {action.busy ? "Sending…" : "Send change request"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <ErrorText error={action.error} />
            <div className="grid gap-2 sm:grid-cols-2">
              <Button variant="secondary" disabled={action.busy} onClick={() => setMode("reject")}>
                <RotateCcw className="size-4" /> Request changes
              </Button>
              <Button variant="accent" disabled={action.busy} onClick={() => decide("accepted")}>
                <CheckCircle2 className="size-4" /> {action.busy ? "Approving…" : "Approve"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </AuthCard>
  );
}
