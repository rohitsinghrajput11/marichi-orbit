"use client";

import { CheckCircle2, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

const points = [
  "Cross-functional projects and tasks in one place",
  "Milestones, timesheets, and budgets that stay in sync",
  "Effortless client reviews with full accountability",
];

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const [currentYear, setCurrentYear] = useState<number>();

  useEffect(() => {
    const timer = window.setTimeout(() => setCurrentYear(new Date().getFullYear()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="grid min-h-screen flex-1 bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {/* Left Form Column */}
      <div className="flex flex-col justify-between px-6 py-8 sm:px-14 lg:px-20">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="relative flex size-6 shrink-0 items-center justify-center">
            <svg viewBox="0 0 32 32" className="size-full" fill="none" aria-hidden="true">
              <circle cx="16" cy="9" r="4.6" fill="#f06a6a" />
              <circle cx="8.5" cy="21.5" r="4.6" fill="#f06a6a" />
              <circle cx="23.5" cy="21.5" r="4.6" fill="#f06a6a" />
            </svg>
          </span>
          <span className="text-[21px] font-bold tracking-tight text-foreground">Marichi Orbit</span>
        </Link>

        <div className="my-auto flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[390px]">
            <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-[11px] font-semibold text-accent-ink">
              <Sparkles className="size-3" />
              <span>Workspace Portal</span>
            </div>
            <h1 className="text-[34px] leading-[1.1] font-bold tracking-[-0.04em] text-foreground">{title}</h1>
            {subtitle && <p className="mt-2 text-sm leading-relaxed text-muted">{subtitle}</p>}
            <div className="mt-8">{children}</div>

            {/* Social Proof matching Asana Screenshot 5 */}
            <div className="mt-8 border-t border-border/60 pt-6">
              <p className="text-center text-[11px] font-semibold tracking-wider text-muted uppercase">
                85% of Fortune 100 companies choose Marichi Orbit
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-5 text-muted/70 opacity-70 grayscale transition-opacity hover:opacity-100">
                <span className="font-serif text-sm font-bold tracking-tighter">amazon</span>
                <span className="font-sans text-xs font-semibold tracking-tight">&gt; accenture</span>
                <span className="font-serif text-xs font-bold italic">Johnson&amp;Johnson</span>
                <span className="text-xs font-bold tracking-widest uppercase">DELL</span>
                <span className="text-[11px] font-bold tracking-widest uppercase">MERCK</span>
              </div>
            </div>
          </div>
        </div>

        <div className="text-xs text-muted">
          <span>&copy; {currentYear ?? ""} Marichi Orbit · Built for high-velocity teams</span>
        </div>
      </div>

      {/* Right Hero Column - Asana Vibe */}
      <div className="relative m-3 hidden flex-col justify-between overflow-hidden rounded-[28px] bg-[#101113] p-14 ring-1 ring-white/[0.06] text-white lg:flex">
        <div className="pointer-events-none absolute -top-40 left-1/2 size-[650px] -translate-x-1/2 rounded-full bg-gradient-to-tr from-[#f06a6a]/20 to-[#a32244]/10 blur-[140px]" />
        <div className="dot-grid-dark pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />

        {/* Decorative Floating Card UI Mockup */}
        <div className="relative z-10 my-auto flex flex-col items-center">
          <div className="w-full max-w-md space-y-3.5 rounded-3xl border border-white/10 bg-[#212225] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <span className="size-3 rounded-full bg-[#f06a6a]" />
                <span className="text-xs font-semibold tracking-wide text-white/90">Q4 Product Launch</span>
              </div>
              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-medium text-emerald-400">On Track</span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-4 items-center justify-center rounded-full bg-emerald-500 text-white">
                    <CheckCircle2 className="size-3 stroke-[3]" />
                  </span>
                  <span className="text-white/80 line-through">Brand design system updates</span>
                </div>
                <span className="text-[10.5px] text-white/40">Today</span>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="size-4 rounded-full border border-white/30" />
                  <span className="text-white">Customer acceptance sign-off</span>
                </div>
                <span className="rounded-full bg-[#f06a6a]/20 px-1.5 py-0.5 text-[10px] text-[#ff8e8e]">Priority</span>
              </div>

              <div className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="size-4 rounded-full border border-white/30" />
                  <span className="text-white">Deliverable milestone verification</span>
                </div>
                <span className="text-[10.5px] text-white/40">Nov 12</span>
              </div>
            </div>
          </div>
        </div>

        {/* Hero Copy */}
        <div className="relative z-10 mt-6">
          <p className="text-[40px] font-bold leading-[1.06] tracking-[-0.04em] text-white">
            Where teams collaborate, deliver, and celebrate.
          </p>
          <p className="mt-3 text-sm text-white/70 max-w-md">
            Keep projects on schedule, team members aligned, and stakeholders informed with zero friction.
          </p>
          <ul className="mt-6 space-y-2.5 text-xs text-white/85">
            {points.map((p) => (
              <li key={p} className="flex items-center gap-2.5">
                <CheckCircle2 className="size-4 text-[#f06a6a]" strokeWidth={2.2} />
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
