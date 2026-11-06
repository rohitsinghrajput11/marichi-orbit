"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { download } from "@/lib/api";
import { useAction } from "@/lib/use-api";
import { Button } from "@/components/ui";

type Query = Record<string, string | number | boolean | undefined | null>;

const FORMATS = [
  { value: "csv", label: "CSV" },
  { value: "xlsx", label: "Excel (.xlsx)" },
  { value: "pdf", label: "PDF" },
];

export function ExportMenu({ path, fileName, query, label = "Export", size = "md", variant = "secondary" }: { path: string; fileName: string; query?: Query; label?: string; size?: "sm" | "md"; variant?: "secondary" | "ghost" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const action = useAction();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function run(format: string) {
    setOpen(false);
    action.run(() => download(path, `${fileName}.${format}`, { ...query, format }));
  }

  return (
    <div ref={ref} className="relative inline-flex items-center gap-2">
      {action.error && <span className="max-w-60 truncate text-xs text-danger" title={action.error}>{action.error}</span>}
      <Button variant={variant} size={size} disabled={action.busy} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        {action.busy ? "Exporting…" : label}
        <ChevronDown className="text-muted" />
      </Button>
      {open && (
        <div role="menu" className="animate-dialog absolute top-full right-0 z-30 mt-1.5 w-40 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-pop">
          {FORMATS.map((f) => (
            <button key={f.value} role="menuitem" className="block w-full cursor-pointer rounded-lg px-3 py-1.5 text-left text-xs font-medium text-foreground hover:bg-surface-2 transition-colors" onClick={() => run(f.value)}>
              {f.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
