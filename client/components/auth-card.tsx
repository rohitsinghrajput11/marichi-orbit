import { CircleCheck } from "lucide-react";
import type { ReactNode } from "react";
import { LogoMark } from "./logo";

const points = ["Product and client delivery in one place", "Milestones, timesheets and budgets that stay in sync", "Client sign-off with a full audit trail"];

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen flex-1 bg-background lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-16 lg:px-20">
        <div className="flex items-center gap-2.5">
          <LogoMark />
          <span className="text-[14.5px] font-semibold tracking-[-0.01em]">Marichi Orbit</span>
        </div>
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-[380px]">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">Marichi Labs / Orbit</p>
            <h1 className="text-[32px] font-semibold tracking-[-0.045em]">{title}</h1>
            {subtitle && <p className="mt-2 leading-relaxed text-muted">{subtitle}</p>}
            <div className="mt-8">{children}</div>
          </div>
        </div>
        <p className="text-xs text-muted">Marichi Labs · Orbit</p>
      </div>

      <div className="relative hidden overflow-hidden bg-[#17232c] lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_75%_18%,rgba(228,122,77,0.32),transparent_60%),linear-gradient(145deg,#17232c_10%,#243946_100%)]" />
        <div className="absolute inset-0 opacity-[0.09] [background-image:linear-gradient(rgba(255,255,255,0.6)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.6)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" />
        <svg viewBox="0 0 600 600" className="absolute -top-24 -right-24 size-[640px] text-white/15" fill="none" aria-hidden>
          <ellipse cx="300" cy="300" rx="270" ry="110" transform="rotate(-28 300 300)" stroke="currentColor" strokeWidth="1.2" />
          <ellipse cx="300" cy="300" rx="200" ry="80" transform="rotate(-28 300 300)" stroke="currentColor" strokeWidth="1" />
          <circle cx="300" cy="300" r="56" fill="#e8590c" fillOpacity="0.9" />
          <circle cx="300" cy="300" r="90" fill="#e8590c" fillOpacity="0.12" />
          <circle cx="505" cy="176" r="10" fill="white" fillOpacity="0.85" />
          <circle cx="146" cy="372" r="6" fill="white" fillOpacity="0.5" />
        </svg>
        <div className="relative flex h-full flex-col justify-end p-14 text-white">
          <p className="max-w-md text-[42px] leading-[1.04] font-semibold tracking-[-0.055em]">Make the work visible.</p>
          <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-white/60">A calmer command center for teams that take delivery seriously.</p>
          <ul className="mt-8 space-y-3 text-[14px] text-white/75">
            {points.map((p) => (
              <li key={p} className="flex items-center gap-3">
                <CircleCheck className="size-[18px] text-[#ff8a4c]" strokeWidth={1.75} />
                {p}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
