"use client";

import { useRef, useState } from "react";
import { api, download } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import type { Attachment, Project } from "@/lib/types";
import { refName } from "@/lib/types";
import { Badge, Button, ErrorText, Modal, Select, Spinner, Table, Td, formatDateTime } from "@/components/ui";

type Doc = Attachment & { previousVersionId?: string };

function formatSize(bytes: number) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** i;
  return `${value >= 10 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}

export function FilesTab({ project }: { project: Project }) {
  const { me } = useAuth();
  const internal = !me?.user.isExternal;
  const { data, error, loading, reload } = useApi<Doc[]>("/attachments", { projectId: project._id });
  const [visibility, setVisibility] = useState("internal");
  const [versionOf, setVersionOf] = useState<Doc | null>(null);
  const [historyOf, setHistoryOf] = useState<Doc | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const action = useAction();

  const superseded = new Set((data ?? []).map((f) => f.previousVersionId).filter(Boolean));
  const files = (data ?? []).filter((f) => !superseded.has(f._id));

  function pick(target: Doc | null) {
    setVersionOf(target);
    input.current?.click();
  }

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    form.append("projectId", project._id);
    form.append("visibility", versionOf?.visibility ?? (internal ? visibility : "shared"));
    if (versionOf) form.append("previousVersionId", versionOf._id);
    await action.run(() => api("/attachments", { body: form }));
    setVersionOf(null);
    reload();
  }

  async function del(file: Doc) {
    if (!confirm(`Delete ${file.fileName}?`)) return;
    await action.run(() => api(`/attachments/${file._id}`, { method: "DELETE" }));
    reload();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-muted">
          {files.length} file{files.length === 1 ? "" : "s"}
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
                <button className="cursor-pointer text-left font-medium hover:underline" onClick={() => action.run(() => download(`/attachments/${file._id}/download`, file.fileName))}>
                  {file.fileName}
                </button>
                {file.fileType && <div className="text-xs text-muted">{file.fileType}</div>}
              </Td>
              <Td>
                {file.version > 1 ? (
                  <button className="cursor-pointer text-primary hover:underline" onClick={() => setHistoryOf(file)}>
                    v{file.version}
                  </button>
                ) : (
                  "v1"
                )}
              </Td>
              <Td className="tabular-nums whitespace-nowrap">{formatSize(file.size)}</Td>
              <Td>
                <Badge tone={file.visibility === "shared" ? "blue" : "gray"}>{file.visibility}</Badge>
              </Td>
              <Td>{refName(file.uploadedBy)}</Td>
              <Td className="whitespace-nowrap">{formatDateTime(file.createdAt)}</Td>
              <Td className="text-right whitespace-nowrap">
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
      {historyOf && <VersionsModal file={historyOf} onClose={() => setHistoryOf(null)} />}
    </div>
  );
}

function VersionsModal({ file, onClose }: { file: Doc; onClose: () => void }) {
  const { data, error, loading } = useApi<Doc[]>(`/attachments/${file._id}/versions`);
  const action = useAction();

  return (
    <Modal open onClose={onClose} title={`Versions of ${file.fileName}`} wide>
      <div className="flex flex-col gap-3">
        <ErrorText error={error ?? action.error} />
        {loading ? (
          <Spinner />
        ) : (
          <ul className="divide-y rounded-md border">
            {data?.map((v) => (
              <li key={v._id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div>
                  <div className="font-medium">
                    v{v.version} · {v.fileName}
                  </div>
                  <div className="text-xs text-muted">
                    {formatSize(v.size)} · {formatDateTime(v.createdAt)}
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
