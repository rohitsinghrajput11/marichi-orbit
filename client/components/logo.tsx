import { cn } from "./ui";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span className={cn("relative flex size-7 shrink-0 items-center justify-center rounded-lg bg-foreground text-background shadow-xs", className)}>
      <svg viewBox="0 0 24 24" className="size-[70%]" fill="none" aria-hidden>
        <ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(-28 12 12)" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.6" />
        <circle cx="12" cy="12" r="3.6" fill="var(--accent)" />
        <circle cx="19.4" cy="7.6" r="1.5" fill="currentColor" />
      </svg>
    </span>
  );
}

export function Wordmark({ name = "Marichi Orbit" }: { name?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <LogoMark />
      <span className="truncate text-[14.5px] font-semibold tracking-[-0.01em]">{name}</span>
    </span>
  );
}
