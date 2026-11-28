"use client";

import { Palette } from "lucide-react";
import { useState } from "react";
import { Button, Card, ErrorText, Field, Input, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";

const SWATCHES = ["#f06a6a", "#151617", "#2563eb", "#0f766e", "#7c3aed", "#ea580c", "#be123c", "#15803d"];

function BrandingForm({ org, onSaved }: { org: { name: string; brandColor?: string; hasLogo?: boolean; logoUpdatedAt?: string }; onSaved: () => void }) {
  const [color, setColor] = useState(org.brandColor || "#f06a6a");
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const action = useAction();
  const valid = /^#[0-9a-fA-F]{6}$/.test(color);
  const logoSrc = org.hasLogo ? `/api/v1/organizations/current/logo?v=${encodeURIComponent(org.logoUpdatedAt ?? "")}` : null;

  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
          <Palette className="size-4.5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Branding on documents</h2>
          <p className="mt-0.5 text-xs text-muted">Your logo and colour appear on invoices, proposals, signed contracts and every PDF and Excel export.</p>

          <div className="mt-5 grid gap-6 md:grid-cols-2">
            <div className="space-y-3">
              <Field label="Logo (PNG or JPG, up to 512 KB)">
                <Input type="file" accept="image/png,image/jpeg" className="pt-1.5" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={!file || action.busy}
                  onClick={() =>
                    action.run(async () => {
                      const fd = new FormData();
                      fd.append("file", file!);
                      await api("/organizations/current/logo", { method: "PUT", body: fd });
                      setFile(null);
                      setNotice("Logo uploaded");
                      onSaved();
                    })
                  }
                >
                  Upload logo
                </Button>
                {org.hasLogo && (
                  <Button variant="ghost" className="text-danger" disabled={action.busy} onClick={() => confirm("Remove the logo?") && action.run(async () => { await api("/organizations/current/logo", { method: "DELETE" }); onSaved(); })}>
                    Remove logo
                  </Button>
                )}
              </div>
              <Field label="Brand colour">
                <div className="flex items-center gap-2">
                  <input type="color" value={valid ? color : "#f06a6a"} onChange={(e) => setColor(e.target.value)} className="h-10 w-12 cursor-pointer rounded-lg border border-border bg-surface" />
                  <Input value={color} onChange={(e) => setColor(e.target.value)} className="w-32 font-mono" maxLength={7} />
                </div>
              </Field>
              <div className="flex flex-wrap gap-1.5">
                {SWATCHES.map((s) => (
                  <button key={s} type="button" title={s} onClick={() => setColor(s)} className="size-6 cursor-pointer rounded-full ring-offset-2 ring-offset-surface hover:ring-2 hover:ring-border-strong" style={{ background: s }} />
                ))}
              </div>
              <Button variant="accent" disabled={!valid || action.busy} onClick={() => action.run(async () => { await api("/organizations/current", { method: "PATCH", body: { brandColor: color.toLowerCase() } }); setNotice("Colour saved"); onSaved(); })}>
                Save colour
              </Button>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-medium text-muted">Preview</div>
              <div className="overflow-hidden rounded-xl border border-border bg-white p-4 text-[#151617] shadow-xs">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {logoSrc ? <img src={logoSrc} alt="Logo" className="max-h-10 max-w-36 object-contain" /> : <div className="text-lg font-bold">{org.name}</div>}
                    {logoSrc && <div className="mt-1 text-xs font-semibold">{org.name}</div>}
                  </div>
                  <div className="text-xl font-bold" style={{ color: valid ? color : undefined }}>
                    INVOICE
                  </div>
                </div>
                <div className="mt-4 rounded-md px-3 py-1.5 text-[11px] font-semibold text-white" style={{ background: valid ? color : "#151617" }}>
                  Description · Qty · Rate · Amount
                </div>
                <div className="space-y-1 px-3 py-2 text-[11px] text-[#555]">
                  <div>Design & development · 1 · 50,000.00</div>
                  <div>Hosting setup · 1 · 5,000.00</div>
                </div>
              </div>
            </div>
          </div>
          <ErrorText error={action.error} />
          {notice && <p className="mt-2 text-xs font-medium text-emerald-600 dark:text-emerald-300">{notice}</p>}
        </div>
      </div>
    </Card>
  );
}

export function BrandingSettings() {
  const { data, error, loading, reload } = useApi<{ name: string; brandColor?: string; hasLogo?: boolean; logoUpdatedAt?: string }>("/organizations/current");
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorText error={error} />;
  if (!data) return null;
  return <BrandingForm key={`${data.brandColor}-${data.logoUpdatedAt}`} org={data} onSaved={reload} />;
}
