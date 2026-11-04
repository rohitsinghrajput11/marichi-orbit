"use client";

import { Inbox, Loader2, X, type LucideIcon } from "lucide-react";
import { useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md";
};

export function Button({ variant = "primary", size = "md", className, ...props }: ButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
        size === "sm" ? "h-8 rounded px-2.5 text-xs [&_svg]:size-3.5" : "h-10 px-4",
        variant === "primary" && "bg-primary text-primary-foreground shadow-xs hover:bg-primary/85",
        variant === "secondary" && "border border-border bg-surface text-foreground shadow-xs hover:border-border-strong hover:bg-surface-2",
        variant === "danger" && "bg-danger text-white shadow-xs hover:bg-danger/90",
        variant === "ghost" && "text-foreground/80 hover:bg-surface-2 hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

const fieldClass =
  "rounded-md border border-border bg-surface px-3 py-2 text-foreground shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-muted/70 hover:border-border-strong focus:border-accent focus:ring-[3px] focus:ring-ring disabled:cursor-not-allowed disabled:bg-surface-2 disabled:opacity-70";

const width = (className?: string) => (/(^|\s)(w-|max-w-|flex-1)/.test(className ?? "") ? "" : "w-full");

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(fieldClass, width(props.className), "h-9 py-0", props.className)} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className={cn(fieldClass, width(props.className), "resize-y leading-relaxed", props.className)} />;
}

export function Select({ options, placeholder, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { options: (string | { value: string; label: string })[]; placeholder?: string }) {
  return (
    <select {...props} className={cn(fieldClass, width(props.className), "select-chevron h-9 cursor-pointer appearance-none py-0 pr-9", props.className)}>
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
      <span className="text-[12.5px] font-medium text-foreground/85">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-md border border-border bg-surface shadow-xs", className)}>{children}</div>;
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[25px] font-semibold tracking-[-0.035em] text-foreground">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const tones: Record<string, string> = {
  green: "bg-success/10 text-success ring-success/20",
  red: "bg-danger/10 text-danger ring-danger/20",
  amber: "bg-warning/10 text-warning ring-warning/25",
  blue: "bg-info/10 text-info ring-info/20",
  gray: "bg-surface-2 text-muted ring-border",
};

const dots: Record<string, string> = {
  green: "bg-success",
  red: "bg-danger",
  amber: "bg-warning",
  blue: "bg-info",
  gray: "bg-muted/60",
};

const statusTone: Record<string, string> = {
  done: "green", completed: "green", approved: "green", active: "green", closed: "gray", resolved: "green", released: "green", accepted: "green", paid: "green", low: "gray",
  in_progress: "blue", in_review: "blue", submitted: "amber", pending: "amber", planned: "gray", draft: "gray", open: "amber", medium: "amber", review: "blue",
  rejected: "red", blocked: "red", cancelled: "gray", high: "red", critical: "red", overdue: "red", invited: "amber", suspended: "red", disabled: "red", locked: "red",
  on_track: "green", at_risk: "amber", off_track: "red", submitted_to_client: "amber", ready_for_invoice: "amber", invoiced: "green", todo: "gray", backlog: "gray", inactive: "gray", archived: "gray", expired: "gray", terminated: "red",
};

export function Badge({ children, tone }: { children: ReactNode; tone?: string }) {
  const key = tone ?? (typeof children === "string" ? statusTone[children.toLowerCase()] ?? "gray" : "gray");
  const status = typeof children === "string" && !tone;
  return (
    <span className={cn("inline-flex h-[22px] items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium whitespace-nowrap ring-1 ring-inset", tones[key] ?? tones.gray)}>
      {status && <span className={cn("size-1.5 rounded-full", dots[key] ?? dots.gray)} />}
      {typeof children === "string" ? labelize(children) : children}
    </span>
  );
}

export function labelize(value: string) {
  return value.replace(/[_-]/g, " ").replace(/^\w/, (c) => c.toUpperCase());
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
    <div className="animate-overlay fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/45 p-4 pt-[8vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div className={cn("animate-dialog w-full rounded-2xl border border-border bg-surface shadow-pop", wide ? "max-w-2xl" : "max-w-md")} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between gap-4 px-6 pt-5 pb-1">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          <button onClick={onClose} className="-mr-2 flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-foreground" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="px-6 pt-3 pb-6">{children}</div>
      </div>
    </div>
  );
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) {
  return (
    <Card className="overflow-x-auto">
      <table className="w-full text-left">
        <thead className="border-b border-border bg-surface-2/50">
          <tr>
            {head.map((h, i) => (
              <th key={`${h}-${i}`} className="h-10 px-4 text-xs font-medium whitespace-nowrap text-muted">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border [&>tr]:transition-colors [&>tr:hover]:bg-surface-2/40">{children}</tbody>
      </table>
      {empty && <Empty text="Nothing here yet" />}
    </Card>
  );
}

export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cn("h-12 px-4 py-2.5 align-middle", className)}>{children}</td>;
}

export function Empty({ text, icon: Icon = Inbox }: { text: string; icon?: LucideIcon }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
      <span className="flex size-10 items-center justify-center rounded-xl border border-border bg-surface-2 text-muted">
        <Icon className="size-[18px]" strokeWidth={1.75} />
      </span>
      <span className="max-w-xs text-muted">{text}</span>
    </div>
  );
}

export function Spinner() {
  return (
    <div className="flex items-center justify-center gap-2 px-4 py-14 text-muted">
      <Loader2 className="size-4 animate-spin" />
      <span>Loading…</span>
    </div>
  );
}

export function ErrorText({ error }: { error?: string | null }) {
  if (!error) return null;
  return <div className="rounded-lg border border-danger/25 bg-danger/[0.07] px-3 py-2.5 text-[13px] text-danger">{error}</div>;
}

export function Stat({ label, value, sub, icon: Icon }: { label: string; value: ReactNode; sub?: string; icon?: LucideIcon }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-medium text-muted">{label}</span>
        {Icon && <Icon className="size-4 text-muted/80" strokeWidth={1.75} />}
      </div>
      <div className="mt-2 text-[26px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{value}</div>
      {sub && <div className="mt-2 text-xs text-muted">{sub}</div>}
    </Card>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="mb-6 flex gap-5 overflow-x-auto border-b border-border [scrollbar-width:none]">
      {tabs.map((t) => (
        <button
          key={t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            "relative -mb-px cursor-pointer border-b-2 pt-1 pb-2.5 whitespace-nowrap transition-colors",
            value === t.value ? "border-foreground font-medium text-foreground" : "border-transparent text-muted hover:text-foreground",
          )}
        >
          {t.label}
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

export function toDateInput(value?: string | null) {
  return value ? value.slice(0, 10) : "";
}
