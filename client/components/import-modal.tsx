"use client";

import { Download, FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { Badge, Button, ErrorText, Modal, cn } from "@/components/ui";
import { api, download } from "@/lib/api";
import { useAction } from "@/lib/use-api";

type Kind = "clients" | "projects";

type Result = { row: number; status: string; name?: string; key?: string; errors: string[] };

type Response = { total: number; valid: number; invalid: number; created: number; results: Result[] };

const HINTS: Record<Kind, string> = {
  clients: "Required: Name. Clients with an Email (or Contact Email) get a passwordless portal invite when imported.",
  projects: "Required: Name, Type and Workspace. Service projects also need Client, Start/Due Date, SOW ID, Billing Model and Contract Value. Product projects need Product Line, Release Version and Target Quarter. Import clients first.",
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

export function ImportModal({ kind, open, onClose, onDone }: { kind: Kind; open: boolean; onClose: () => void; onDone: () => void }) {
  const { busy, error, run } = useAction();
  const template = useAction();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Response | null>(null);
  const [imported, setImported] = useState(false);
  const label = kind === "clients" ? "clients" : "projects";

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
      const res = await api<Response>(`/imports/${kind}`, { body: { ...content, dryRun } });
      setResult(res);
      setImported(!dryRun);
      if (!dryRun && res.created) onDone();
    });
  };

  const validated = !!result && !imported && result.invalid === 0 && result.total > 0;
  const ok = (r: Result) => r.status === "valid" || r.status === "created";

  return (
    <Modal open={open} onClose={close} title={`Bulk upload ${label}`} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-2/60 p-4">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
              <FileSpreadsheet className="size-4.5" />
            </div>
            <div className="text-xs text-muted">
              <div className="font-semibold text-foreground">Step 1 · Download the Excel template</div>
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

        <ErrorText error={error} />

        {result && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
              {imported ? (
                <span>
                  {result.created} of {result.total} {label} imported
                </span>
              ) : (
                <span>
                  {result.valid} ready, {result.invalid} with errors, {result.total} rows
                </span>
              )}
              {!imported && result.invalid > 0 && <span className="text-xs text-muted">Fix the rows below and upload again.</span>}
            </div>
            <div className="max-h-72 overflow-y-auto rounded-xl border border-border text-xs">
              {result.results.map((r) => (
                <div key={r.row} className="flex items-start gap-3 border-b border-border px-3 py-2 last:border-b-0">
                  <span className="w-14 shrink-0 text-muted">Row {r.row}</span>
                  <Badge tone={ok(r) ? "green" : "red"}>{r.status}</Badge>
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
                {busy && validated ? "Importing…" : validated ? `Import ${result!.valid} ${label}` : "Import"}
              </Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
