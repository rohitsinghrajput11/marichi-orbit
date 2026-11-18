"use client";

import { CheckCircle2, FileUp, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { Badge, Button, ErrorText, Field, Modal, Textarea } from "@/components/ui";
import type { WorkItem } from "@/lib/types";

export type CompleteClientPayload = {
  note?: string;
  file?: File;
};

export function CompleteClientModal(props: {
  open: boolean;
  item: WorkItem | null;
  clientName?: string;
  onClose: () => void;
  onConfirm: (payload: CompleteClientPayload) => Promise<void> | void;
  busy?: boolean;
}) {
  if (!props.open || !props.item) return null;
  return <CompleteClientModalContent key={props.item._id} {...props} item={props.item} />;
}

function CompleteClientModalContent({
  open,
  item,
  clientName,
  onClose,
  onConfirm,
  busy,
}: {
  open: boolean;
  item: WorkItem;
  clientName?: string;
  onClose: () => void;
  onConfirm: (payload: CompleteClientPayload) => Promise<void> | void;
  busy?: boolean;
}) {
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      setError(null);
      await onConfirm({
        note: note.trim() || undefined,
        file: file || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to complete item.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Complete & Notify Client" wide>
      <form onSubmit={handleSubmit} className="space-y-4 text-[13px]">
        <div className="flex items-start gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600">
            <CheckCircle2 className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-foreground">
                {item.key} · {item.title}
              </span>
              {clientName && (
                <Badge variant="neutral" className="bg-surface-2 text-[11px]">
                  Client: {clientName}
                </Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-muted">
              Marking this task complete will automatically notify the client on their portal and email them deliverable details.
            </p>
          </div>
        </div>

        <Field
          label="Deliverable note / Message for client (optional)"
          hint="Summarize the outcome, provide instructions, or highlight key points"
        >
          <Textarea
            rows={3}
            placeholder="e.g. Hi team, the finalized assets have been uploaded for your review. Please test the attached build..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>

        <div>
          <label className="text-[12.5px] font-medium text-foreground/85">
            Attach deliverable file (optional)
          </label>
          <p className="mb-2 text-xs text-muted">
            Upload the asset, document, design export, or deliverable archive to share with the client.
          </p>

          {file ? (
            <div className="flex items-center justify-between rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs">
              <div className="flex items-center gap-2 truncate">
                <FileUp className="size-4 text-accent shrink-0" />
                <span className="font-medium truncate">{file.name}</span>
                <span className="text-muted">({(file.size / 1024).toFixed(1)} KB)</span>
              </div>
              <button
                type="button"
                className="text-muted hover:text-foreground cursor-pointer p-1"
                onClick={() => setFile(null)}
              >
                <X className="size-4" />
              </button>
            </div>
          ) : (
            <div className="relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border/80 bg-surface/50 p-5 text-center hover:border-accent/50 hover:bg-surface-2/40 transition-colors">
              <FileUp className="size-6 text-muted mb-1.5" />
              <p className="text-xs font-medium text-foreground">
                Click to browse or drag and drop deliverable file
              </p>
              <p className="text-[11px] text-muted mt-0.5">
                PDF, ZIP, PNG, DOCX, XLSX, MP4 up to 100MB
              </p>
              <input
                type="file"
                className="absolute inset-0 opacity-0 cursor-pointer"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setFile(f);
                }}
              />
            </div>
          )}
        </div>

        <ErrorText error={error} />

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy || submitting}>
            Cancel
          </Button>
          <Button variant="accent" disabled={busy} className="gap-1.5 font-semibold">
            <Sparkles className="size-3.5" />
            {busy ? "Completing…" : "Complete & Notify Client"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
