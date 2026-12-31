"use client";

import { AppsSettings } from "@/components/settings/apps-settings";
import { ApprovalRules } from "@/components/settings/approval-rules";
import { BrandingSettings } from "@/components/settings/branding-settings";
import { ChatSettings } from "@/components/settings/chat-settings";
import { useState } from "react";
import { QrCode } from "@/components/qr-code";
import { Badge, Button, Card, ConfirmModal, ErrorText, Field, Input, PageHeader, Select, Spinner, Tabs, Textarea, labelize, toDateInput } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import type { Role } from "@/lib/types";

type CustomField = {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "dropdown" | "user" | "checkbox";
  options?: string[];
  projectType?: "product" | "service" | "both";
  entity?: "project" | "work_item";
  required?: boolean;
};

type Organization = {
  _id: string;
  name: string;
  description?: string;
  logoUrl?: string;
  timeZone?: string;
  currency?: string;
  workingDays?: number[];
  holidays?: { date: string; name: string }[];
  sessionIdleTimeoutMinutes?: number;
  mfaRequiredRoles?: string[];
  budgetAlertThresholds?: number[];
  crApprovalLimits?: { AM: number; PG: number; FN: number };
  executiveCrThreshold?: number;
  requireSubtasksDoneForDone?: boolean;
  requireAcceptanceCriteriaForDone?: boolean;
  orgAdminCanManageRoles?: boolean;
  orgAdminCanViewBudgets?: boolean;
  customFields?: CustomField[];
};

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <h2 className="font-semibold">{title}</h2>
      {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
      <div className="mt-4">{children}</div>
    </Card>
  );
}

function Success({ text }: { text: string | null }) {
  if (!text) return null;
  return <div className="rounded-md border border-success/30 bg-success/10 px-3 py-2 text-success">{text}</div>;
}

export default function SettingsPage() {
  const { can, me } = useAuth();
  const [tab, setTab] = useState("profile");
  const tabs = [
    { value: "profile", label: "Profile" },
    { value: "security", label: "Security" },
    ...(!me?.user.isExternal ? [{ value: "apps", label: "Apps & calendar" }] : []),
    ...(can("org.settings.view") ? [{ value: "organization", label: "Organization" }] : []),
    ...(can("org.settings.manage") ? [{ value: "branding", label: "Branding" }, { value: "approvals", label: "Approval rules" }, { value: "integrations", label: "Integrations" }] : []),
  ];
  return (
    <div>
      <PageHeader title="Settings" description="Your profile, account security and organization preferences." />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === "profile" && <ProfileTab />}
      {tab === "security" && <SecurityTab />}
      {tab === "apps" && <AppsSettings />}
      {tab === "organization" && can("org.settings.view") && <OrganizationTab />}
      {tab === "branding" && can("org.settings.manage") && <BrandingSettings />}
      {tab === "approvals" && can("org.settings.manage") && <ApprovalRules />}
      {tab === "integrations" && can("org.settings.manage") && <ChatSettings />}
    </div>
  );
}

function ProfileTab() {
  const { me, reload } = useAuth();
  const [name, setName] = useState(me?.user.name ?? "");
  const [phone, setPhone] = useState(me?.user.phone ?? "");
  const [avatar, setAvatar] = useState(me?.user.avatar ?? "");
  const [emailNotifications, setEmailNotifications] = useState(me?.user.emailNotifications ?? true);
  const [saved, setSaved] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  if (!me) return <Spinner />;
  const roles = [...new Set(me.bindings.map((b) => b.roleCode))];

  const handleToggleEmail = async (nextVal: boolean) => {
    if (me.user.isExternal) return;
    setEmailNotifications(nextVal);
    setSaved(null);
    try {
      await api("/users/me", { method: "PATCH", body: { emailNotifications: nextVal } });
      await reload();
      setSaved(nextVal ? "Email notifications enabled" : "Email notifications muted");
    } catch {
      setEmailNotifications(!nextVal);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(null);
    run(async () => {
      await api("/users/me", {
        method: "PATCH",
        body: {
          name,
          phone,
          avatar,
          emailNotifications: me.user.isExternal ? true : emailNotifications,
        },
      });
      await reload();
      setSaved("Profile updated");
    });
  };

  return (
    <div className="grid max-w-3xl gap-4">
      <Section title="Profile">
        <form onSubmit={submit} className="space-y-4">
          <div className="flex items-center gap-4">
            {avatar ? (
              <img src={avatar} alt="" className="h-14 w-14 rounded-full border object-cover" />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent/15 text-lg font-semibold text-accent">{name.charAt(0).toUpperCase() || "?"}</div>
            )}
            <div>
              <div className="font-medium">{me.user.email}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {roles.map((r) => (
                  <Badge key={r} tone="blue">
                    {r}
                  </Badge>
                ))}
                {me.user.isExternal && <Badge tone="amber">External</Badge>}
              </div>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
            </Field>
            <Field label="Phone">
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Avatar URL">
                <Input value={avatar} onChange={(e) => setAvatar(e.target.value)} maxLength={500} placeholder="https://…" />
              </Field>
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-card p-4 transition-colors">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">Email Notifications</span>
                  {me.user.isExternal ? (
                    <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-500">
                      Compulsory for clients
                    </span>
                  ) : (
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      emailNotifications ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-500" : "border-border bg-muted/40 text-muted"
                    }`}>
                      {emailNotifications ? "Active" : "Muted"}
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted max-w-md">
                  {me.user.isExternal
                    ? "Email notifications are mandatory for client accounts to ensure prompt delivery of project deliverables, sign-off requests, and critical blocker notices."
                    : "Receive email updates alongside in-app notifications whenever someone assigns you a task, mentions you, or posts project updates."}
                </p>
              </div>

              <div className="relative inline-flex items-center shrink-0 pt-0.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={me.user.isExternal ? true : emailNotifications}
                  disabled={me.user.isExternal}
                  onClick={() => handleToggleEmail(!emailNotifications)}
                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2 ${
                    me.user.isExternal
                      ? "bg-[#f06a6a]/60 cursor-not-allowed opacity-80"
                      : emailNotifications
                      ? "bg-[#f06a6a] cursor-pointer"
                      : "bg-border-strong hover:bg-muted/50 cursor-pointer"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                      (me.user.isExternal || emailNotifications) ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          <ErrorText error={error} />
          <Success text={saved} />
          <Button disabled={busy}>{busy ? "Saving…" : "Save profile"}</Button>
        </form>
      </Section>
      <Section title="Role assignments" description="Roles you currently hold and where they apply.">
        {me.bindings.length === 0 ? (
          <div className="text-muted">No active roles.</div>
        ) : (
          <div className="divide-y rounded-md border">
            {me.bindings.map((b) => (
              <div key={b._id} className="flex items-center justify-between px-3 py-2">
                <span className="font-mono text-xs font-medium">{b.roleCode}</span>
                <span className="text-xs text-muted">{labelize(b.scopeType)}</span>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

function SecurityTab() {
  return (
    <div className="grid max-w-3xl gap-4">
      <PasswordSection />
      <MfaSection />
      <SessionsSection />
    </div>
  );
}

function PasswordSection() {
  const { reload } = useAuth();
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const { busy, error, setError, run } = useAction();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(null);
    if (newPassword !== confirm) return setError("Passwords don't match");
    run(async () => {
      await api("/auth/change-password", { body: { currentPassword, newPassword } });
      setCurrent("");
      setNew("");
      setConfirm("");
      setSaved("Password changed");
      await reload();
    });
  };

  return (
    <Section title="Change password" description="Use at least 12 characters.">
      <form onSubmit={submit} className="space-y-3">
        <Field label="Current password">
          <Input type="password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="New password">
            <Input type="password" value={newPassword} onChange={(e) => setNew(e.target.value)} autoComplete="new-password" minLength={12} required />
          </Field>
          <Field label="Confirm new password">
            <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" minLength={12} required />
          </Field>
        </div>
        <ErrorText error={error} />
        <Success text={saved} />
        <Button disabled={busy}>{busy ? "Updating…" : "Change password"}</Button>
      </form>
    </Section>
  );
}

function MfaSection() {
  const { me, reload } = useAuth();
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const enabled = !!me?.user.mfaEnabled;

  const start = () =>
    run(async () => {
      setMessage(null);
      setSetup(await api("/auth/me/mfa/setup", { method: "POST" }));
      setCode("");
    });

  const enable = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const res = await api<{ recoveryCodes: string[] }>("/auth/me/mfa/enable", { body: { code: code.trim() } });
      setRecoveryCodes(res.recoveryCodes);
      setSetup(null);
      setCode("");
      await reload();
    });
  };

  const disable = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api("/auth/me/mfa/disable", { body: { code: code.trim() } });
      setCode("");
      setRecoveryCodes([]);
      setMessage("Two-factor authentication disabled");
      await reload();
    });
  };

  return (
    <Section title="Two-factor authentication" description="Protect your account with an authenticator app.">
      <div className="space-y-4">
        {recoveryCodes.length > 0 && (
          <div className="space-y-2">
            <div className="text-sm font-medium">Save your recovery codes. Each works once and they won&apos;t be shown again.</div>
            <div className="grid grid-cols-2 gap-2 rounded-md bg-surface-2 p-3 font-mono text-sm sm:grid-cols-4">
              {recoveryCodes.map((c) => (
                <div key={c}>{c}</div>
              ))}
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => navigator.clipboard.writeText(recoveryCodes.join("\n"))}>
                Copy
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setRecoveryCodes([])}>
                Done
              </Button>
            </div>
          </div>
        )}
        {enabled ? (
          <form onSubmit={disable} className="space-y-3">
            <div className="flex items-center gap-2">
              <Badge tone="green">Enabled</Badge>
              <span className="text-muted">Your account requires a code at sign-in.</span>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="w-40">
                <Field label="Code to disable">
                  <Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} minLength={6} required />
                </Field>
              </div>
              <Button variant="danger" disabled={busy}>
                {busy ? "Disabling…" : "Disable"}
              </Button>
            </div>
          </form>
        ) : setup ? (
          <form onSubmit={enable} className="space-y-3">
            <div className="flex flex-wrap items-start gap-4">
              <div className="rounded-md border bg-white p-3">
                <QrCode value={setup.otpauthUrl} />
              </div>
              <div className="min-w-0 flex-1 space-y-3">
                <div className="rounded-md bg-surface-2 px-3 py-2 text-xs">
                  <div className="text-muted">Or enter this key manually</div>
                  <div className="mt-0.5 break-all font-mono">{setup.secret}</div>
                </div>
                <Field label="6-digit code">
                  <Input autoFocus value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} minLength={6} required />
                </Field>
                <div className="flex gap-2">
                  <Button disabled={busy}>{busy ? "Enabling…" : "Enable"}</Button>
                  <Button type="button" variant="ghost" onClick={() => setSetup(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            </div>
          </form>
        ) : (
          <div className="flex items-center gap-3">
            <Badge tone="gray">Disabled</Badge>
            <Button size="sm" disabled={busy} onClick={start}>
              Set up two-factor
            </Button>
          </div>
        )}
        <ErrorText error={error} />
        <Success text={message} />
      </div>
    </Section>
  );
}

function SessionsSection() {
  const { busy, error, run } = useAction();
  const [confirm, setConfirm] = useState(false);
  const logoutAll = () =>
    run(async () => {
      await api("/auth/logout-all", { method: "POST" });
      window.location.href = "/login";
    });
  return (
    <Section title="Sessions" description="Sign out everywhere if you think your account was accessed by someone else.">
      <div className="space-y-3">
        <ErrorText error={error} />
        <Button variant="danger" disabled={busy} onClick={() => setConfirm(true)}>
          {busy ? "Signing out…" : "Log out all sessions"}
        </Button>
      </div>
      <ConfirmModal
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={logoutAll}
        title="Log out all sessions"
        message="You will be signed out of every device, including this one, and redirected to the login page."
        confirmLabel="Log out everywhere"
        danger
      />
    </Section>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DEFAULT_MFA_ROLES = ["SA", "OA", "SEC", "FN", "PG", "AM", "PM", "PD"];

type FieldForm = { key: string; label: string; type: CustomField["type"]; options: string; entity: string; projectType: string; required: boolean };

type OrgForm = {
  name: string;
  description: string;
  logoUrl: string;
  timeZone: string;
  currency: string;
  workingDays: number[];
  holidays: { date: string; name: string }[];
  sessionIdleTimeoutMinutes: string;
  mfaRequiredRoles: string[];
  budgetAlertThresholds: string;
  crAM: string;
  crPG: string;
  crFN: string;
  executiveCrThreshold: string;
  requireSubtasksDoneForDone: boolean;
  requireAcceptanceCriteriaForDone: boolean;
  orgAdminCanManageRoles: boolean;
  orgAdminCanViewBudgets: boolean;
  customFields: FieldForm[];
};

function toForm(org: Organization): OrgForm {
  return {
    name: org.name ?? "",
    description: org.description ?? "",
    logoUrl: org.logoUrl ?? "",
    timeZone: org.timeZone ?? "",
    currency: org.currency ?? "INR",
    workingDays: org.workingDays ?? [1, 2, 3, 4, 5],
    holidays: (org.holidays ?? []).map((h) => ({ date: toDateInput(h.date), name: h.name })),
    sessionIdleTimeoutMinutes: String(org.sessionIdleTimeoutMinutes ?? 30),
    mfaRequiredRoles: org.mfaRequiredRoles ?? [],
    budgetAlertThresholds: (org.budgetAlertThresholds ?? []).join(", "),
    crAM: String(org.crApprovalLimits?.AM ?? 0),
    crPG: String(org.crApprovalLimits?.PG ?? 0),
    crFN: String(org.crApprovalLimits?.FN ?? 0),
    executiveCrThreshold: String(org.executiveCrThreshold ?? 0),
    requireSubtasksDoneForDone: !!org.requireSubtasksDoneForDone,
    requireAcceptanceCriteriaForDone: !!org.requireAcceptanceCriteriaForDone,
    orgAdminCanManageRoles: !!org.orgAdminCanManageRoles,
    orgAdminCanViewBudgets: !!org.orgAdminCanViewBudgets,
    customFields: (org.customFields ?? []).map((f) => ({
      key: f.key,
      label: f.label,
      type: f.type,
      options: (f.options ?? []).join(", "),
      entity: f.entity ?? "work_item",
      projectType: f.projectType ?? "both",
      required: !!f.required,
    })),
  };
}

function toPayload(f: OrgForm): Record<string, unknown> {
  const list = (s: string) =>
    s
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  return {
    name: f.name.trim(),
    description: f.description,
    ...(f.logoUrl.trim() ? { logoUrl: f.logoUrl.trim() } : {}),
    timeZone: f.timeZone.trim(),
    currency: f.currency.trim().toUpperCase(),
    workingDays: [...f.workingDays].sort(),
    holidays: f.holidays.filter((h) => h.date && h.name.trim()).map((h) => ({ date: h.date, name: h.name.trim() })),
    sessionIdleTimeoutMinutes: Number(f.sessionIdleTimeoutMinutes),
    mfaRequiredRoles: [...f.mfaRequiredRoles].sort(),
    budgetAlertThresholds: list(f.budgetAlertThresholds).map(Number),
    crApprovalLimits: { AM: Number(f.crAM), PG: Number(f.crPG), FN: Number(f.crFN) },
    executiveCrThreshold: Number(f.executiveCrThreshold),
    requireSubtasksDoneForDone: f.requireSubtasksDoneForDone,
    requireAcceptanceCriteriaForDone: f.requireAcceptanceCriteriaForDone,
    orgAdminCanManageRoles: f.orgAdminCanManageRoles,
    orgAdminCanViewBudgets: f.orgAdminCanViewBudgets,
    customFields: f.customFields.map((c) => ({
      key: c.key.trim(),
      label: c.label.trim(),
      type: c.type,
      ...(c.type === "dropdown" ? { options: list(c.options) } : {}),
      entity: c.entity,
      projectType: c.projectType,
      required: c.required,
    })),
  };
}

function OrganizationTab() {
  const { data, error, loading, reload } = useApi<Organization>("/organizations/current");
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorText error={/permission|forbidden/i.test(error) ? "You don't have access to organization settings." : error} />;
  if (!data) return null;
  return <OrganizationForm org={data} onSaved={reload} />;
}

function Check({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2">
      <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span>{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );
}

function OrganizationForm({ org, onSaved }: { org: Organization; onSaved: () => void }) {
  const { can } = useAuth();
  const [form, setForm] = useState<OrgForm>(() => toForm(org));
  const [saved, setSaved] = useState<string | null>(null);
  const roles = useApi<Role[]>("/admin/roles");
  const { busy, error, run } = useAction();
  const editable = can("org.settings.manage") || can("org.sso.manage") || can("org.billing.manage");
  const set = <K extends keyof OrgForm>(key: K, value: OrgForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const roleCodes = [...new Set([...(roles.data ?? []).filter((r) => r.status === "active" && !r.isExternal).map((r) => r.code), ...DEFAULT_MFA_ROLES, ...form.mfaRequiredRoles])];

  const updateField = (i: number, patch: Partial<FieldForm>) => set("customFields", form.customFields.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));
  const updateHoliday = (i: number, patch: Partial<{ date: string; name: string }>) => set("holidays", form.holidays.map((h, idx) => (idx === i ? { ...h, ...patch } : h)));
  const toggle = (list: number[] | string[], value: number | string) => ((list as (number | string)[]).includes(value) ? (list as (number | string)[]).filter((x) => x !== value) : [...list, value]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(null);
    const before = toPayload(toForm(org));
    const after = toPayload(form);
    const body = Object.fromEntries(Object.entries(after).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k])));
    if (Object.keys(body).length === 0) return setSaved("No changes to save");
    run(async () => {
      await api("/organizations/current", { method: "PATCH", body });
      setSaved("Organization settings saved");
      onSaved();
    });
  };

  return (
    <form onSubmit={submit} className="grid max-w-4xl gap-4">
      <fieldset disabled={!editable} className="contents">
        <Section title="General">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name">
              <Input value={form.name} onChange={(e) => set("name", e.target.value)} required maxLength={200} />
            </Field>
            <Field label="Logo URL">
              <Input type="url" value={form.logoUrl} onChange={(e) => set("logoUrl", e.target.value)} placeholder="https://…" />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Description">
                <Textarea value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={2000} rows={2} />
              </Field>
            </div>
            <Field label="Time zone">
              <Input value={form.timeZone} onChange={(e) => set("timeZone", e.target.value)} maxLength={60} placeholder="Asia/Kolkata" />
            </Field>
            <Field label="Currency">
              <Input value={form.currency} onChange={(e) => set("currency", e.target.value.toUpperCase())} maxLength={3} pattern="[A-Za-z]{3}" required />
            </Field>
          </div>
        </Section>

        <Section title="Calendar" description="Working days and holidays used for scheduling and timesheets.">
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {DAYS.map((d, i) => {
                const active = form.workingDays.includes(i + 1);
                return (
                  <label key={d} className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 ${active ? "border-accent bg-accent/10" : ""}`}>
                    <input type="checkbox" checked={active} onChange={() => set("workingDays", toggle(form.workingDays, i + 1) as number[])} />
                    {d}
                  </label>
                );
              })}
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-muted">Holidays</span>
                <Button type="button" size="sm" variant="secondary" onClick={() => set("holidays", [...form.holidays, { date: "", name: "" }])}>
                  Add holiday
                </Button>
              </div>
              {form.holidays.length === 0 && <div className="text-xs text-muted">No holidays configured.</div>}
              <div className="space-y-2">
                {form.holidays.map((h, i) => (
                  <div key={i} className="flex gap-2">
                    <Input type="date" className="w-44" value={h.date} onChange={(e) => updateHoliday(i, { date: e.target.value })} required />
                    <Input value={h.name} onChange={(e) => updateHoliday(i, { name: e.target.value })} placeholder="Holiday name" maxLength={120} required />
                    <Button type="button" variant="ghost" className="text-danger" onClick={() => set("holidays", form.holidays.filter((_, idx) => idx !== i))}>
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Section>

        <Section title="Security" description="Changing these requires the security administration permission.">
          <div className="space-y-4">
            <div className="w-56">
              <Field label="Session idle timeout (minutes)">
                <Input type="number" min={5} max={1440} value={form.sessionIdleTimeoutMinutes} onChange={(e) => set("sessionIdleTimeoutMinutes", e.target.value)} required />
              </Field>
            </div>
            <div>
              <div className="mb-2 text-xs font-medium text-muted">Roles that must use two-factor authentication</div>
              <div className="flex flex-wrap gap-2">
                {roleCodes.map((code) => {
                  const active = form.mfaRequiredRoles.includes(code);
                  return (
                    <label key={code} className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-xs ${active ? "border-accent bg-accent/10" : ""}`}>
                      <input type="checkbox" checked={active} onChange={() => set("mfaRequiredRoles", toggle(form.mfaRequiredRoles, code) as string[])} />
                      {code}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        </Section>

        <Section title="Budgets & change requests">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Budget alert thresholds (%)" hint="Comma separated, up to 5 values">
              <Input value={form.budgetAlertThresholds} onChange={(e) => set("budgetAlertThresholds", e.target.value)} pattern="\s*\d+(\s*,\s*\d+){0,4}\s*" placeholder="50, 80, 100" />
            </Field>
            <Field label="Executive CR threshold">
              <Input type="number" min={0} value={form.executiveCrThreshold} onChange={(e) => set("executiveCrThreshold", e.target.value)} required />
            </Field>
            <Field label="CR approval limit · Account Manager">
              <Input type="number" min={0} value={form.crAM} onChange={(e) => set("crAM", e.target.value)} required />
            </Field>
            <Field label="CR approval limit · Program Manager">
              <Input type="number" min={0} value={form.crPG} onChange={(e) => set("crPG", e.target.value)} required />
            </Field>
            <Field label="CR approval limit · Finance">
              <Input type="number" min={0} value={form.crFN} onChange={(e) => set("crFN", e.target.value)} required />
            </Field>
          </div>
        </Section>

        <Section title="Workflow rules">
          <div className="space-y-2">
            <Check label="Require all subtasks done before marking an item done" checked={form.requireSubtasksDoneForDone} onChange={(v) => set("requireSubtasksDoneForDone", v)} />
            <Check label="Require acceptance criteria met before marking an item done" checked={form.requireAcceptanceCriteriaForDone} onChange={(v) => set("requireAcceptanceCriteriaForDone", v)} />
          </div>
        </Section>

        <Section title="Delegation" description="Changing these requires the billing administration permission.">
          <div className="space-y-2">
            <Check label="Organization admins can manage roles" checked={form.orgAdminCanManageRoles} onChange={(v) => set("orgAdminCanManageRoles", v)} />
            <Check label="Organization admins can view budgets" checked={form.orgAdminCanViewBudgets} onChange={(v) => set("orgAdminCanViewBudgets", v)} />
          </div>
        </Section>

        <Section title="Custom fields" description="Extra fields shown on projects or work items.">
          <div className="space-y-3">
            {form.customFields.length === 0 && <div className="text-xs text-muted">No custom fields defined.</div>}
            {form.customFields.map((c, i) => (
              <div key={i} className="rounded-md border bg-surface-2/40 p-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  <Field label="Key">
                    <Input value={c.key} onChange={(e) => updateField(i, { key: e.target.value })} pattern="[a-z][a-zA-Z0-9_]{1,39}" placeholder="e.g. riskLevel" required />
                  </Field>
                  <Field label="Label">
                    <Input value={c.label} onChange={(e) => updateField(i, { label: e.target.value })} maxLength={80} required />
                  </Field>
                  <Field label="Type">
                    <Select value={c.type} onChange={(e) => updateField(i, { type: e.target.value as FieldForm["type"] })} options={["text", "number", "date", "dropdown", "user", "checkbox"]} />
                  </Field>
                  <Field label="Entity">
                    <Select value={c.entity} onChange={(e) => updateField(i, { entity: e.target.value })} options={["work_item", "project"]} />
                  </Field>
                  <Field label="Project type">
                    <Select value={c.projectType} onChange={(e) => updateField(i, { projectType: e.target.value })} options={["both", "product", "service"]} />
                  </Field>
                  <div className="flex items-end pb-2">
                    <Check label="Required" checked={c.required} onChange={(v) => updateField(i, { required: v })} />
                  </div>
                  {c.type === "dropdown" && (
                    <div className="sm:col-span-3">
                      <Field label="Options" hint="Comma separated">
                        <Input value={c.options} onChange={(e) => updateField(i, { options: e.target.value })} required />
                      </Field>
                    </div>
                  )}
                </div>
                <div className="mt-2 text-right">
                  <Button type="button" size="sm" variant="ghost" className="text-danger" onClick={() => set("customFields", form.customFields.filter((_, idx) => idx !== i))}>
                    Remove
                  </Button>
                </div>
              </div>
            ))}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => set("customFields", [...form.customFields, { key: "", label: "", type: "text", options: "", entity: "work_item", projectType: "both", required: false }])}
            >
              Add custom field
            </Button>
          </div>
        </Section>
      </fieldset>

      {editable ? (
        <div className="sticky bottom-0 flex items-center gap-3 border-t bg-background py-3">
          <Button disabled={busy}>{busy ? "Saving…" : "Save changes"}</Button>
          <Button type="button" variant="ghost" onClick={() => setForm(toForm(org))}>
            Reset
          </Button>
          <div className="flex-1">
            <ErrorText error={error} />
            <Success text={saved} />
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted">You can view these settings but not change them.</p>
      )}
    </form>
  );
}
