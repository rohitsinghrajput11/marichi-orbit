"use client";

import { Download, FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { Badge, Button, ErrorText, Modal, cn } from "@/components/ui";
import { api, download } from "@/lib/api";
import { useAction } from "@/lib/use-api";

type Kind = "clients" | "projects" | "users" | "tasks";

type Result = { row: number; status: string; name?: string; key?: string; errors: string[] };

type Response = { total: number; valid: number; invalid: number; created: number; updated: number; results: Result[] };

const LABEL: Record<Kind, string> = { clients: "clients", projects: "projects", users: "people", tasks: "tasks" };

const HINTS: Record<Kind, string> = {
  clients: "Required: Name. Clients with an Email (or Contact Email) get portal access. Rows with an ID (from Export) update that client.",
  projects: "Required: Name, Type and Workspace. Service projects also need Client, dates, SOW ID, Billing Model and Contract Value. Product projects need Product Line, Release Version and Target Quarter. Rows with an ID (from Export) update that project.",
  tasks: "Required: Title. Use Export to download the current tasks, edit them in Excel and upload the same file: rows with an ID update that task, rows without one are created. Status changes must follow the normal workflow.",
  users: "Required: Name, Email and Role. Project roles (PM, TL, TM) need a project code in Scope Name. Fill Team to add people to a team; existing people are just added to the team.",
};

const TONE: Record<string, "green" | "red" | "blue" | "gray"> = {
  valid: "green",
  created: "green",
  update: "blue",
  updated: "blue",
  unchanged: "gray",
  invalid: "red",
  failed: "red",
};

function readFile(file: File) {
  return new Promise<{ csv?: string; xlsx?: string }>((resolve, reject) => {
    const reader = new FileReader();
    const xlsx = file.name.toLowerCase().endsWith(".xlsx");
    reader.onload = () => {
      const result = String(reader.result);
      resolve(xlsx ? { xlsx: result.slice(result.indexOf(",") + 1) } : { csv: result });
    };
    reader.onerror = () => reject(new Error("Could not read the file"));
    if (xlsx) reader.readAsDataURL(file);
    else reader.readAsText(file);
  });
}

export function ExportButton({ kind, projectId, label = "Export" }: { kind: "clients" | "projects" | "tasks"; projectId?: string; label?: string }) {
  const action = useAction();
  return (
    <>
      {action.error && <span className="max-w-60 truncate text-xs text-danger" title={action.error}>{action.error}</span>}
      <Button variant="secondary" disabled={action.busy} onClick={() => action.run(() => download(`/imports/export/${kind}`, `${kind}-${new Date().toISOString().slice(0, 10)}.xlsx`, projectId ? { projectId } : undefined))}>
        <Download className="size-4" />
        {action.busy ? "Exporting…" : label}
      </Button>
    </>
  );
}

export function ImportModal({ kind, open, onClose, onDone, projectId }: { kind: Kind; open: boolean; onClose: () => void; onDone: () => void; projectId?: string }) {
  const { busy, error, run } = useAction();
  const template = useAction();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Response | null>(null);
  const [imported, setImported] = useState(false);
  const [sendInvites, setSendInvites] = useState(true);
  const label = LABEL[kind];
  const invites = kind === "clients" || kind === "users";

  const reset = () => {
    setResult(null);
    setImported(false);
  };

  const close = () => {
    setFile(null);
    reset();
    onClose();
  };

  const submit = (dryRun: boolean) => {
    if (!file) return;
    run(async () => {
      const content = await readFile(file);
      const res = await api<Response>(`/imports/${kind}`, { body: { ...content, dryRun, sendInvites, ...(projectId ? { projectId } : {}) } });
      setResult(res);
      setImported(!dryRun);
      if (!dryRun && (res.created || res.updated)) onDone();
    });
  };

  const changes = result ? result.results.filter((r) => r.status === "valid" || r.status === "update").length : 0;
  const validated = !!result && !imported && result.invalid === 0 && changes > 0;
  const count = (status: string) => result?.results.filter((r) => r.status === status).length ?? 0;

  return (
    <Modal open={open} onClose={close} title={`Bulk upload ${label}`} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-2/60 p-4">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
              <FileSpreadsheet className="size-4.5" />
            </div>
            <div className="text-xs text-muted">
              <div className="font-semibold text-foreground">Step 1 · Download the Excel template{kind !== "users" && " (or Export to edit existing ones)"}</div>
              <p className="mt-0.5 max-w-md">{HINTS[kind]}</p>
            </div>
          </div>
          <Button size="sm" variant="secondary" disabled={template.busy} onClick={() => template.run(() => download(`/imports/templates/${kind}`, `${kind}-import-template.xlsx`))}>
            <Download className="size-3.5" />
            {template.busy ? "Downloading…" : "Template"}
          </Button>
        </div>
        <ErrorText error={template.error} />

        <label
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors",
            file ? "border-accent/50 bg-accent/5" : "border-border hover:border-accent/40 hover:bg-surface-2/50"
          )}
        >
          <span className="text-sm font-semibold text-foreground">{file ? file.name : "Step 2 · Choose your filled .xlsx or .csv file"}</span>
          <span className="text-xs text-muted">{file ? "Click to choose a different file" : `Up to 500 ${label} per file`}</span>
          <input
            type="file"
            accept=".xlsx,.csv"
            className="sr-only"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              reset();
              e.target.value = "";
            }}
          />
        </label>

        {invites && !imported && (
          <div className="grid gap-2 sm:grid-cols-2">
            {[
              { value: true, title: "Send invites now", text: kind === "clients" ? "Clients get the portal welcome email right away" : "People get their invitation email right away" },
              { value: false, title: "Send invites later", text: kind === "clients" ? "Accounts are created; send from the Clients page when ready" : "Accounts are created; use Resend invite on the People page when ready" },
            ].map((o) => (
              <button
                key={o.title}
                type="button"
                onClick={() => setSendInvites(o.value)}
                className={cn(
                  "cursor-pointer rounded-xl border px-3.5 py-2.5 text-left transition-colors",
                  sendInvites === o.value ? "border-accent bg-accent/5" : "border-border hover:bg-surface-2/50"
                )}
              >
                <div className="text-xs font-semibold text-foreground">{o.title}</div>
                <div className="mt-0.5 text-[11.5px] text-muted">{o.text}</div>
              </button>
            ))}
          </div>
        )}

        <ErrorText error={error} />

        {result && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
              {imported ? (
                <span>
                  {result.created} created, {result.updated} updated{result.invalid ? `, ${result.invalid} failed` : ""}
                </span>
              ) : (
                <span>
                  {count("valid")} new, {count("update")} to update, {count("unchanged")} unchanged, {result.invalid} with errors
                </span>
              )}
              {!imported && result.invalid > 0 && <span className="text-xs text-muted">Fix the rows below and upload again.</span>}
            </div>
            <div className="max-h-72 overflow-y-auto rounded-xl border border-border text-xs">
              {result.results.map((r) => (
                <div key={r.row} className="flex items-start gap-3 border-b border-border px-3 py-2 last:border-b-0">
                  <span className="w-14 shrink-0 text-muted">Row {r.row}</span>
                  <Badge tone={TONE[r.status] ?? "gray"}>{r.status === "valid" ? "new" : r.status}</Badge>
                  <div className="min-w-0">
                    <div className="font-medium text-foreground">
                      {r.name || "—"}
                      {r.key && <span className="ml-2 font-mono text-muted">{r.key}</span>}
                    </div>
                    {r.errors.length > 0 && <div className="mt-0.5 text-danger">{r.errors.join("; ")}</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-border pt-3">
          {imported ? (
            <Button variant="accent" onClick={close}>
              Done
            </Button>
          ) : (
            <>
              <Button variant="secondary" disabled={!file || busy} onClick={() => submit(true)}>
                {busy && !validated ? "Checking…" : "Validate"}
              </Button>
              <Button variant="accent" disabled={!file || busy || !validated} onClick={() => submit(false)}>
                {busy && validated ? "Importing…" : validated ? `Import ${changes} ${changes === 1 ? "row" : "rows"}` : "Import"}
              </Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
