"use client";

import { AlertTriangle, CalendarDays, Clock, Flag, Folder, Tag, User, Zap } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Modal, cn, formatDate, labelize } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";

type Preview = {
  title: string;
  project: { _id: string; code: string; name: string } | null;
  assignee: { _id: string; name: string } | null;
  dueDate?: string;
  priority?: string;
  type: string;
  estimateHours?: number;
  warnings: string[];
  ready: boolean;
};

function Chip({ icon: Icon, children, tone }: { icon: typeof Flag; children: React.ReactNode; tone?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium", tone ?? "border-border bg-surface-2/60 text-foreground")}>
      <Icon className="size-3 opacity-70" />
      {children}
    </span>
  );
}

export function QuickAdd({ open, onClose, projectId }: { open: boolean; onClose: () => void; projectId?: string }) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ _id: string; key: string; title: string }[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    const value = text.trim();
    const id = ++seq.current;
    const t = window.setTimeout(async () => {
      if (!value) {
        if (id === seq.current) setPreview(null);
        return;
      }
      try {
        const res = await api<Preview>("/quick-add/preview", { body: { text: value, projectId } });
        if (id === seq.current) setPreview(res);
      } catch (e) {
        if (id === seq.current) setError(errorMessage(e));
      }
    }, 250);
    return () => window.clearTimeout(t);
  }, [text, projectId]);

  const close = () => {
    setText("");
    setPreview(null);
    setError(null);
    setCreated([]);
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const item = await api<{ _id: string; key: string; title: string }>("/quick-add", { body: { text: text.trim(), projectId } });
      setCreated((list) => [item, ...list].slice(0, 5));
      setText("");
      setPreview(null);
      window.dispatchEvent(new Event("orbit:work-items-changed"));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title="Quick add" wide>
      <form onSubmit={submit} className="space-y-3">
        <div className="relative">
          <Zap className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-accent" />
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            maxLength={500}
            placeholder={projectId ? "Fix login @asha tomorrow !high" : "Fix login @asha tomorrow #SVC-003 !high"}
            className="h-12 w-full rounded-2xl border border-border bg-surface pr-24 pl-10 text-[15px] shadow-xs outline-none transition-all focus:border-accent focus:ring-4 focus:ring-ring"
          />
          <button type="submit" disabled={busy || !preview?.ready} className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">
            {busy ? "Adding…" : "Add ↵"}
          </button>
        </div>

        {preview && (
          <div className="space-y-2 rounded-2xl border border-border bg-surface-2/40 p-3">
            <div className="text-sm font-semibold">{preview.title || <span className="text-muted">Task title…</span>}</div>
            <div className="flex flex-wrap gap-1.5">
              {preview.project && <Chip icon={Folder}>{preview.project.code} · {preview.project.name}</Chip>}
              {preview.assignee && <Chip icon={User}>{preview.assignee.name}</Chip>}
              {preview.dueDate && <Chip icon={CalendarDays}>Due {formatDate(preview.dueDate)}</Chip>}
              {preview.priority && <Chip icon={Flag} tone={preview.priority === "critical" || preview.priority === "high" ? "border-danger/30 bg-danger/10 text-danger" : undefined}>{labelize(preview.priority)}</Chip>}
              {preview.type !== "task" && <Chip icon={Tag}>{labelize(preview.type)}</Chip>}
              {preview.estimateHours !== undefined && <Chip icon={Clock}>{preview.estimateHours}h</Chip>}
            </div>
            {preview.warnings.map((w) => (
              <div key={w} className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
                <AlertTriangle className="size-3.5" /> {w}
              </div>
            ))}
          </div>
        )}
        {error && <div className="rounded-xl bg-danger/10 px-3 py-2 text-xs font-medium text-danger">{error}</div>}

        {created.length > 0 && (
          <div className="space-y-1">
            <div className="text-xs font-medium text-muted">Added — keep typing to add more</div>
            {created.map((c) => (
              <Link key={c._id} href={`/work-items/${c._id}`} onClick={close} className="flex items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-surface-2">
                <span className="text-emerald-600">✓</span>
                <span className="font-mono text-muted">{c.key}</span>
                <span className="truncate">{c.title}</span>
              </Link>
            ))}
          </div>
        )}

        <div className="grid gap-x-4 gap-y-1 border-t border-border pt-3 text-[11.5px] text-muted sm:grid-cols-2">
          <span><b className="font-mono text-foreground">#SVC-003</b> project{projectId ? " (optional here)" : ""}</span>
          <span><b className="font-mono text-foreground">@asha</b> or <b className="font-mono text-foreground">@me</b> assignee</span>
          <span><b className="font-mono text-foreground">today, tomorrow, fri, next week, 5 Dec, 15/12, in 3 days</b></span>
          <span><b className="font-mono text-foreground">!high !critical !low</b> or <b className="font-mono text-foreground">!!</b> priority</span>
          <span><b className="font-mono text-foreground">/bug /story /feature</b> type</span>
          <span><b className="font-mono text-foreground">~3h</b> estimate · Press <b className="font-mono text-foreground">Q</b> anywhere to open</span>
        </div>
      </form>
    </Modal>
  );
}
