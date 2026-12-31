"use client";

import { Check, CheckCircle2, Inbox, Loader2, X, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";

// ─── Global toast ─────────────────────────────────────────────────────────────
let _toastId = 0;
export function toast(message: string, type: "success" | "error" | "info" = "success") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("app:toast", { detail: { message, type } }));
}

type ToastEntry = { id: number; message: string; type: "success" | "error" | "info" };
export function ToastContainer() {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  useEffect(() => {
    const handler = (e: Event) => {
      const { message, type } = (e as CustomEvent).detail as ToastEntry;
      const id = ++_toastId;
      setToasts((ts) => [...ts.slice(-3), { id, message, type }]);
      setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), 4000);
    };
    window.addEventListener("app:toast", handler);
    return () => window.removeEventListener("app:toast", handler);
  }, []);
  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-[200] flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((t) => (
        <div key={t.id} className="animate-rise pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-border bg-surface px-4 py-2.5 text-[13px] font-medium shadow-pop">
          {t.type === "success" && <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />}
          {t.type === "error" && <X className="size-4 shrink-0 text-danger" />}
          {t.type === "info" && <span className="size-2 shrink-0 rounded-full bg-blue-500" />}
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
}

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost" | "accent";
  size?: "sm" | "md" | "lg";
};

export function Button({ variant = "primary", size = "md", className, ...props }: ButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full font-semibold whitespace-nowrap transition-all outline-none select-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-[0.5px] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
        size === "sm" ? "h-8 px-3.5 text-xs [&_svg]:size-3.5" : size === "lg" ? "h-11 px-6 text-sm" : "h-9 px-4.5 text-[13px]",
        variant === "primary" && "bg-primary text-primary-foreground shadow-xs hover:bg-black hover:shadow-card dark:hover:bg-white/90",
        variant === "accent" && "bg-accent text-accent-foreground shadow-xs hover:bg-[var(--accent-hover)] hover:shadow-card",
        variant === "secondary" && "border border-border bg-surface text-foreground shadow-xs hover:border-foreground/40",
        variant === "danger" && "bg-danger text-white shadow-xs hover:bg-danger/90",
        variant === "ghost" && "font-medium text-foreground/80 hover:bg-surface-2 hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

const fieldClass =
  "rounded-xl border border-border bg-surface px-3.5 py-1.5 text-[13.5px] text-foreground shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-muted/65 hover:border-border-strong focus:border-accent focus:ring-4 focus:ring-ring disabled:cursor-not-allowed disabled:bg-surface-2 disabled:opacity-70";

const width = (className?: string) => (/(^|\s)(w-|max-w-|flex-1)/.test(className ?? "") ? "" : "w-full");

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(fieldClass, width(props.className), "h-10", props.className)} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className={cn(fieldClass, width(props.className), "resize-y leading-relaxed", props.className)} />;
}

export function Select({ options, placeholder, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { options: (string | { value: string; label: string })[]; placeholder?: string }) {
  return (
    <select {...props} className={cn(fieldClass, width(props.className), "select-chevron h-10 cursor-pointer appearance-none pr-9", props.className)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => {
        const value = typeof o === "string" ? o : o.value;
        const label = typeof o === "string" ? labelize(o) : o.label;
        return (
          <option key={value} value={value}>
            {label}
          </option>
        );
      })}
    </select>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[12.5px] font-semibold text-foreground/90">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-2xl border border-border/80 bg-surface shadow-xs transition-[box-shadow,border-color,transform]", className)}>{children}</div>;
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="animate-rise mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[28px] leading-[1.1] font-bold tracking-[-0.035em] text-foreground md:text-[32px]">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const tones: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950/40 dark:text-emerald-400 dark:ring-emerald-500/30",
  red: "bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-950/40 dark:text-rose-400 dark:ring-rose-500/30",
  amber: "bg-amber-50 text-amber-700 ring-amber-600/25 dark:bg-amber-950/40 dark:text-amber-400 dark:ring-amber-500/30",
  blue: "bg-blue-50 text-blue-700 ring-blue-600/20 dark:bg-blue-950/40 dark:text-blue-400 dark:ring-blue-500/30",
  purple: "bg-purple-50 text-purple-700 ring-purple-600/20 dark:bg-purple-950/40 dark:text-purple-400 dark:ring-purple-500/30",
  gray: "bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700",
};

const dots: Record<string, string> = {
  green: "bg-emerald-500",
  red: "bg-rose-500",
  amber: "bg-amber-500",
  blue: "bg-blue-500",
  purple: "bg-purple-500",
  gray: "bg-slate-400 dark:bg-slate-500",
};

const statusTone: Record<string, string> = {
  done: "green", completed: "green", approved: "green", active: "green", closed: "gray", resolved: "green", released: "green", accepted: "green", paid: "green", low: "gray",
  in_progress: "blue", in_review: "purple", submitted: "amber", pending: "amber", planned: "gray", draft: "gray", open: "blue", medium: "amber", review: "purple",
  rejected: "red", blocked: "red", cancelled: "gray", high: "red", critical: "red", overdue: "red", invited: "amber", suspended: "red", disabled: "red", locked: "red",
  on_track: "green", at_risk: "amber", off_track: "red", submitted_to_client: "amber", ready_for_invoice: "amber", invoiced: "green", todo: "gray", backlog: "gray", inactive: "gray", archived: "gray", expired: "gray", terminated: "red",
};

export function Badge({ children, tone, className }: { children: ReactNode; tone?: string; className?: string; variant?: string }) {
  const key = tone ?? (typeof children === "string" ? statusTone[children.toLowerCase()] ?? "gray" : "gray");
  const status = typeof children === "string" && !tone;
  return (
    <span className={cn("inline-flex h-[22px] items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-semibold whitespace-nowrap ring-1 ring-inset", tones[key] ?? tones.gray, className)}>
      {status && <span className={cn("size-1.5 rounded-full", dots[key] ?? dots.gray)} />}
      {typeof children === "string" ? labelize(children) : children}
    </span>
  );
}

export function labelize(value: string) {
  return value.replace(/[_-]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function TaskCheckbox({
  checked,
  onChange,
  disabled,
  className,
}: {
  checked: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={cn(
        "group relative flex size-4.5 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-all outline-none focus-visible:ring-2 focus-visible:ring-accent",
        checked
          ? "border-emerald-500 bg-emerald-500 text-white shadow-xs"
          : "border-border-strong bg-transparent text-transparent hover:border-emerald-500 hover:bg-emerald-500/10 hover:text-emerald-600/70",
        disabled && "pointer-events-none opacity-50",
        className,
      )}
    >
      <Check className={cn("size-3 stroke-[2.8]", checked ? "opacity-100" : "opacity-0 group-hover:opacity-100")} />
    </button>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="animate-overlay fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#101113]/55 p-4 pt-[8vh] backdrop-blur-sm" onMouseDown={onClose}>
      <div className={cn("animate-dialog w-full overflow-hidden rounded-3xl border border-border bg-surface shadow-pop", wide ? "max-w-2xl" : "max-w-md")} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between gap-4 border-b border-border/70 px-6 py-4.5">
          <h2 className="text-[17px] font-bold tracking-tight text-foreground">{title}</h2>
          <button onClick={onClose} className="-mr-1 flex size-8 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-foreground" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function InputModal({ open, onClose, onConfirm, title, label, placeholder, defaultValue = "", confirmLabel = "Save" }: {
  open: boolean; onClose: () => void; onConfirm: (value: string) => void;
  title: string; label: string; placeholder?: string; defaultValue?: string; confirmLabel?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  useEffect(() => { if (open) setValue(defaultValue); }, [open, defaultValue]);
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form onSubmit={(e) => { e.preventDefault(); if (value.trim()) { onConfirm(value.trim()); onClose(); } }} className="space-y-4">
        <Field label={label}>
          <Input autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={!value.trim()}>{confirmLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function ConfirmModal({ open, onClose, onConfirm, title, message, confirmLabel = "Confirm", danger = false }: {
  open: boolean; onClose: () => void; onConfirm: () => void;
  title: string; message: string; confirmLabel?: string; danger?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p className="text-sm text-muted leading-relaxed">{message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant={danger ? "danger" : "primary"} onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="border-b border-border bg-surface-2/60">
            <tr>
              {head.map((h, i) => (
                <th key={`${h}-${i}`} className="h-10 px-4 text-[11px] font-bold uppercase tracking-[0.08em] whitespace-nowrap text-muted">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border [&>tr]:transition-colors [&>tr:hover]:bg-surface-2/50">{children}</tbody>
        </table>
      </div>
      {empty && <Empty text="Nothing here yet" />}
    </div>
  );
}

export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cn("h-12 px-4 py-2 align-middle text-[13px]", className)}>{children}</td>;
}

export function Empty({ text, icon: Icon = Inbox }: { text: string; icon?: LucideIcon }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-4 py-14 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <span className="max-w-xs text-sm text-muted">{text}</span>
    </div>
  );
}

export function Spinner() {
  return (
    <div className="flex items-center justify-center gap-2 px-4 py-14 text-muted">
      <Loader2 className="size-4 animate-spin text-accent" />
      <span className="text-sm">Loading…</span>
    </div>
  );
}

export function ErrorText({ error }: { error?: string | null }) {
  if (!error) return null;
  return <div className="rounded-xl border border-danger/20 bg-danger/10 px-3.5 py-2.5 text-[13px] font-medium text-danger">{error}</div>;
}

export function Stat({ label, value, sub, icon: Icon }: { label: string; value: ReactNode; sub?: string; icon?: LucideIcon }) {
  return (
    <Card className="group p-5 hover:-translate-y-0.5 hover:border-foreground/15 hover:shadow-card">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-semibold text-muted">{label}</span>
        {Icon && (
          <span className="flex size-8 items-center justify-center rounded-xl bg-accent-soft text-accent-ink transition-transform group-hover:scale-105">
            <Icon className="size-4" strokeWidth={2} />
          </span>
        )}
      </div>
      <div className="mt-3 text-[30px] leading-none font-bold tracking-[-0.03em] tabular-nums text-foreground">{value}</div>
      {sub && <div className="mt-2 text-xs text-muted">{sub}</div>}
    </Card>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: { value: string; label: string; count?: number }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="mb-6 flex gap-6 overflow-x-auto border-b border-border [scrollbar-width:none]">
      {tabs.map((t) => (
        <button
          key={t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            "group relative -mb-px flex cursor-pointer items-center gap-2 border-b-2 pt-1 pb-3 text-[13.5px] whitespace-nowrap transition-colors",
            value === t.value ? "border-accent font-semibold text-foreground" : "border-transparent text-muted hover:text-foreground",
          )}
        >
          <span>{t.label}</span>
          {typeof t.count === "number" && (
            <span
              className={cn(
                "rounded-full px-1.5 py-0.2 text-[11px] font-semibold tabular-nums",
                value === t.value ? "bg-accent-soft text-accent-ink" : "bg-surface-2 text-muted group-hover:text-foreground",
              )}
            >
              {t.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export function formatDate(value?: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(value?: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function formatMoney(value?: number | null, currency = "USD") {
  if (value === undefined || value === null) return "—";
  return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
}

export function localToday() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function toDateInput(value?: string | null) {
  return value ? value.slice(0, 10) : "";
}
