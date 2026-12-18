"use client";

import { Eye } from "lucide-react";
import { useRef, useState } from "react";
import { api, download } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import type { Attachment, Project } from "@/lib/types";
import { refName } from "@/lib/types";
import { AttachmentVersions, VersionBadge, formatSize, uploadVersion } from "@/components/attachment-versions";
import { Badge, Button, ErrorText, Select, Spinner, Table, Td, formatDateTime } from "@/components/ui";

const PREVIEWABLE = ["image/", "application/pdf", "text/plain", "text/html", "video/", "audio/"];
function canPreview(fileType?: string) {
  return !!fileType && PREVIEWABLE.some((p) => fileType.startsWith(p));
}
function previewUrl(id: string) {
  return `/api/v1/attachments/${id}/preview`;
}

export function FilesTab({ project }: { project: Project }) {
  const { me } = useAuth();
  const internal = !me?.user.isExternal;
  const { data, error, loading, reload } = useApi<Attachment[]>("/attachments", { projectId: project._id });
  const [visibility, setVisibility] = useState("internal");
  const [versionOf, setVersionOf] = useState<Attachment | null>(null);
  const [historyOf, setHistoryOf] = useState<Attachment | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const action = useAction();
  const files = data ?? [];

  function pick(target: Attachment | null) {
    setVersionOf(target);
    input.current?.click();
  }

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (versionOf) {
      await action.run(() => uploadVersion(versionOf._id, file));
    } else {
      const form = new FormData();
      form.append("file", file);
      form.append("projectId", project._id);
      form.append("visibility", internal ? visibility : "shared");
      await action.run(() => api("/attachments", { body: form }));
    }
    setVersionOf(null);
    reload();
  }

  async function del(file: Attachment) {
    if (!confirm(`Delete version ${file.version} of ${file.fileName}?`)) return;
    await action.run(() => api(`/attachments/${file._id}`, { method: "DELETE" }));
    reload();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-muted">
          {files.length} file{files.length === 1 ? "" : "s"} · uploading a file with an existing name adds a new version
        </div>
        <div className="flex items-center gap-2">
          {internal && (
            <div className="w-32">
              <Select value={visibility} onChange={(e) => setVisibility(e.target.value)} options={["internal", "shared"]} />
            </div>
          )}
          <Button onClick={() => pick(null)} disabled={action.busy}>
            {action.busy ? "Uploading…" : "Upload file"}
          </Button>
        </div>
        <input ref={input} type="file" className="hidden" onChange={upload} />
      </div>
      <ErrorText error={error ?? action.error} />
      {loading && !data ? (
        <Spinner />
      ) : (
        <Table head={["Name", "Version", "Size", "Visibility", "Uploaded by", "Uploaded", ""]} empty={!files.length}>
          {files.map((file) => (
            <tr key={file._id} className="hover:bg-surface-2/50">
              <Td>
                <div className="flex items-center gap-1.5">
                  {canPreview(file.fileType) ? (
                    <a href={previewUrl(file._id)} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline text-foreground">
                      {file.fileName}
                    </a>
                  ) : (
                    <button className="cursor-pointer text-left font-medium hover:underline" onClick={() => action.run(() => download(`/attachments/${file._id}/download`, file.fileName))}>
                      {file.fileName}
                    </button>
                  )}
                  {canPreview(file.fileType) && (
                    <a href={previewUrl(file._id)} target="_blank" rel="noopener noreferrer" title="Preview in browser">
                      <Eye className="size-3.5 text-muted hover:text-foreground transition-colors" />
                    </a>
                  )}
                </div>
                {file.fileType && <div className="text-xs text-muted">{file.fileType}</div>}
              </Td>
              <Td className="whitespace-nowrap">
                <VersionBadge attachment={file} onClick={() => setHistoryOf(file)} />
              </Td>
              <Td className="tabular-nums whitespace-nowrap">{formatSize(file.size)}</Td>
              <Td>
                <Badge tone={file.visibility === "shared" ? "blue" : "gray"}>{file.visibility}</Badge>
              </Td>
              <Td>{refName(file.uploadedBy)}</Td>
              <Td className="whitespace-nowrap">{formatDateTime(file.createdAt)}</Td>
              <Td className="text-right whitespace-nowrap">
                {canPreview(file.fileType) && (
                  <a href={previewUrl(file._id)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-lg px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-surface-2 transition-colors">
                    Preview
                  </a>
                )}
                <Button size="sm" variant="ghost" onClick={() => action.run(() => download(`/attachments/${file._id}/download`, file.fileName))}>
                  Download
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setHistoryOf(file)}>
                  Versions
                </Button>
                <Button size="sm" variant="ghost" onClick={() => pick(file)} disabled={action.busy}>
                  New version
                </Button>
                <Button size="sm" variant="ghost" className="text-danger" onClick={() => del(file)} disabled={action.busy}>
                  Delete
                </Button>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {historyOf && <AttachmentVersions attachment={historyOf} onClose={() => setHistoryOf(null)} onChanged={reload} />}
    </div>
  );
}
