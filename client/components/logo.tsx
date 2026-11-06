import { cn } from "./ui";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span className={cn("relative flex size-7 shrink-0 items-center justify-center", className)}>
      <svg viewBox="0 0 32 32" className="size-full" fill="none" aria-hidden="true">
        <circle cx="16" cy="9.5" r="4.6" fill="#f06a6a" />
        <circle cx="9" cy="21" r="4.6" fill="#f26e6e" />
        <circle cx="23" cy="21" r="4.6" fill="#f06a6a" />
      </svg>
    </span>
  );
}

export function Wordmark({ name = "Marichi Orbit" }: { name?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <LogoMark />
      <span className="truncate text-[14px] font-semibold tracking-[-0.01em] text-foreground">{name}</span>
    </span>
  );
}
