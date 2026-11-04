"use client";

import { useRef } from "react";
import { api, download } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";
import type { Attachment } from "@/lib/types";
import { refName } from "@/lib/types";
import { Badge, Button, ErrorText, Modal, Spinner, formatDateTime } from "@/components/ui";

export function formatSize(bytes: number) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** i;
  return `${value >= 10 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}

export function uploadVersion(attachmentId: string, file: File) {
  const form = new FormData();
  form.append("file", file);
  return api<Attachment>(`/attachments/${attachmentId}/versions`, { body: form });
}

export function VersionBadge({ attachment, onClick }: { attachment: Attachment; onClick?: () => void }) {
  const count = attachment.versionCount ?? 1;
  return (
    <button type="button" className="cursor-pointer text-accent hover:underline disabled:cursor-default disabled:text-inherit disabled:no-underline" disabled={!onClick || count < 2} onClick={onClick}>
      v{attachment.version}
      {count > 1 && <span className="ml-1 text-xs text-muted">({count} versions)</span>}
    </button>
  );
}

export function AttachmentVersions({ attachment, canUpload = true, onClose, onChanged }: { attachment: Attachment; canUpload?: boolean; onClose: () => void; onChanged?: () => void }) {
  const { data, error, loading, reload } = useApi<Attachment[]>(`/attachments/${attachment._id}/versions`);
  const input = useRef<HTMLInputElement>(null);
  const action = useAction();

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const created = await action.run(() => uploadVersion(attachment._id, file));
    if (created) {
      reload();
      onChanged?.();
    }
  }

  return (
    <Modal open onClose={onClose} title={`Versions of ${attachment.fileName}`} wide>
      <div className="flex flex-col gap-3">
        <ErrorText error={error ?? action.error} />
        {canUpload && (
          <div className="flex justify-end">
            <Button size="sm" onClick={() => input.current?.click()} disabled={action.busy}>
              {action.busy ? "Uploading…" : "Upload new version"}
            </Button>
            <input ref={input} type="file" className="hidden" onChange={upload} />
          </div>
        )}
        {loading && !data ? (
          <Spinner />
        ) : (
          <ul className="divide-y rounded-md border">
            {data?.map((v, i) => (
              <li key={v._id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-medium">
                    <span className="truncate">
                      v{v.version} · {v.fileName}
                    </span>
                    {i === 0 && <Badge tone="green">latest</Badge>}
                  </div>
                  <div className="text-xs text-muted">
                    {formatSize(v.size)} · {refName(v.uploadedBy)} · {formatDateTime(v.createdAt)}
                  </div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => action.run(() => download(`/attachments/${v._id}/download`, v.fileName))}>
                  Download
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
