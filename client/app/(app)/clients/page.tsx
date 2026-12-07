"use client";

import { Mail, Sparkles, Upload, UserCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ExportButton, ImportModal } from "@/components/import-modal";
import { Badge, Button, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, Textarea, formatDate, formatMoney, labelize, toDateInput } from "@/components/ui";
import { api, money } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import { BILLING_MODELS, type Client, type Contact, type Contract } from "@/lib/types";

function blankToUndefined<T extends Record<string, unknown>>(obj: T) {
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, typeof v === "string" && v.trim() === "" ? undefined : v]));
}

function ClientForm({ client, onDone }: { client?: Client; onDone: () => void }) {
  const [form, setForm] = useState({
    name: client?.name ?? "",
    companyName: client?.companyName ?? "",
    email: client?.email ?? "",
    billingAddress: client?.billingAddress ?? "",
    taxId: client?.taxId ?? "",
  });
  const [contacts, setContacts] = useState<Contact[]>((client?.contacts ?? []).map(({ name, email, phone, title, isPrimary }) => ({ name, email, phone, title, isPrimary })));
  const { busy, error, run } = useAction();

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value });
  const setContact = (index: number, patch: Partial<Contact>) => setContacts(contacts.map((c, i) => (i === index ? { ...c, ...patch } : patch.isPrimary ? { ...c, isPrimary: false } : c)));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const body = {
        ...blankToUndefined(form),
        contacts: contacts.filter((c) => c.name.trim()).map((c) => blankToUndefined({ ...c, isPrimary: !!c.isPrimary })),
      };
      if (client) await api(`/clients/${client._id}`, { method: "PATCH", body });
      else await api("/clients", { body });
      onDone();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {!client && (
        <div className="flex items-start gap-3 rounded-xl border border-accent/20 bg-accent/5 p-3.5">
          <Sparkles className="mt-0.5 size-4 text-accent shrink-0" />
          <div className="text-xs text-muted">
            <span className="font-semibold text-foreground">Instant Client Onboarding</span>
            <p className="mt-0.5">
              Enter the client&apos;s details and email address. An automated welcome email will be sent inviting them to log in to their portal using passwordless 6-digit email OTP.
            </p>
          </div>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Client Name" hint="Client or contact person">
          <Input value={form.name} onChange={set("name")} required autoFocus placeholder="e.g. Acme Corp or John Doe" />
        </Field>
        <Field label="Company name">
          <Input value={form.companyName} onChange={set("companyName")} placeholder="e.g. Acme Technologies Inc." />
        </Field>
        <Field label="Login & Notification Email" hint="Client uses this email to log in via OTP">
          <Input type="email" value={form.email} onChange={set("email")} placeholder="client@company.com" />
        </Field>
        <Field label="Tax ID (optional)">
          <Input value={form.taxId} onChange={set("taxId")} />
        </Field>
      </div>
      <Field label="Billing address (optional)">
        <Textarea value={form.billingAddress} onChange={set("billingAddress")} rows={2} />
      </Field>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-muted">Additional Contacts</span>
          <Button type="button" size="sm" variant="secondary" onClick={() => setContacts([...contacts, { name: "", isPrimary: contacts.length === 0 }])}>
            Add contact
          </Button>
        </div>
        {contacts.length === 0 && <div className="rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted">No additional contacts</div>}
        <div className="space-y-2">
          {contacts.map((c, i) => (
            <div key={i} className="grid gap-2 rounded-md border p-2 sm:grid-cols-2">
              <Input placeholder="Name" value={c.name} onChange={(e) => setContact(i, { name: e.target.value })} required />
              <Input placeholder="Title" value={c.title ?? ""} onChange={(e) => setContact(i, { title: e.target.value })} />
              <Input placeholder="Email" type="email" value={c.email ?? ""} onChange={(e) => setContact(i, { email: e.target.value })} />
              <Input placeholder="Phone" value={c.phone ?? ""} onChange={(e) => setContact(i, { phone: e.target.value })} />
              <div className="flex items-center justify-between sm:col-span-2">
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={!!c.isPrimary} onChange={(e) => setContact(i, { isPrimary: e.target.checked })} />
                  Primary contact
                </label>
                <Button type="button" size="sm" variant="ghost" onClick={() => setContacts(contacts.filter((_, j) => j !== i))}>
                  Remove
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>
      <ErrorText error={error} />
      <div className="flex justify-end gap-2 pt-2 border-t border-border">
        <Button type="submit" variant="accent" disabled={busy}>
          {busy ? "Onboarding…" : client ? "Save changes" : "Onboard client & send invite"}
        </Button>
      </div>
    </form>
  );
}

const CONTRACT_STATUSES = ["draft", "active", "expired", "terminated"];

function ContractForm({ clientId, contract, onDone, onCancel }: { clientId: string; contract?: Contract; onDone: (c: Client) => void; onCancel: () => void }) {
  const [form, setForm] = useState({
    contractId: contract?.contractId ?? "",
    title: contract?.title ?? "",
    value: contract?.value ?? "",
    currency: contract?.currency ?? "INR",
    billingModel: contract?.billingModel ?? "",
    startDate: toDateInput(contract?.startDate),
    endDate: toDateInput(contract?.endDate),
    status: contract?.status ?? "draft",
    fileUrl: contract?.fileUrl ?? "",
  });
  const { busy, error, run } = useAction();
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const body = blankToUndefined(form);
      const path = contract ? `/clients/${clientId}/contracts/${contract._id}` : `/clients/${clientId}/contracts`;
      onDone(await api<Client>(path, { method: contract ? "PATCH" : "POST", body }));
    });
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-md border p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Contract / SOW number">
          <Input value={form.contractId} onChange={set("contractId")} required autoFocus />
        </Field>
        <Field label="Title">
          <Input value={form.title} onChange={set("title")} required />
        </Field>
        <Field label="Value">
          <Input type="number" min="0" step="0.01" value={form.value} onChange={set("value")} />
        </Field>
        <Field label="Currency">
          <Input value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} maxLength={3} pattern="[A-Z]{3}" />
        </Field>
        <Field label="Billing model">
          <Select value={form.billingModel} onChange={set("billingModel")} options={BILLING_MODELS} placeholder="—" />
        </Field>
        <Field label="Status">
          <Select value={form.status} onChange={set("status")} options={CONTRACT_STATUSES} />
        </Field>
        <Field label="Start date">
          <Input type="date" value={form.startDate} onChange={set("startDate")} />
        </Field>
        <Field label="End date">
          <Input type="date" value={form.endDate} onChange={set("endDate")} />
        </Field>
      </div>
      <Field label="Document link (optional)">
        <Input type="url" value={form.fileUrl} onChange={set("fileUrl")} placeholder="https://" />
      </Field>
      <ErrorText error={error} />
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" disabled={busy}>
          {busy ? "Saving…" : contract ? "Save contract" : "Add contract"}
        </Button>
      </div>
    </form>
  );
}

function Contracts({ client, onChange }: { client: Client; onChange: (c: Client) => void }) {
  const permissions = useApi<string[]>("/admin/my-permissions", { scopeType: "client", scopeId: client._id });
  const canManage = !!permissions.data?.includes("contract.manage");
  const [editing, setEditing] = useState<Contract | "new" | null>(null);
  const action = useAction();
  const contracts = client.contracts ?? [];

  const remove = (c: Contract) => {
    if (!confirm(`Remove contract ${c.contractId}?`)) return;
    action.run(async () => onChange(await api<Client>(`/clients/${client._id}/contracts/${c._id}`, { method: "DELETE" })));
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium text-muted">Contracts</span>
        {canManage && !editing && (
          <Button size="sm" variant="secondary" onClick={() => setEditing("new")}>
            Add contract
          </Button>
        )}
      </div>
      {editing && (
        <div className="mb-2">
          <ContractForm
            clientId={client._id}
            contract={editing === "new" ? undefined : editing}
            onCancel={() => setEditing(null)}
            onDone={(c) => {
              setEditing(null);
              onChange(c);
            }}
          />
        </div>
      )}
      {contracts.length === 0 ? (
        <div className="text-muted">No contracts</div>
      ) : (
        <div className="divide-y rounded-md border">
          {contracts.map((c) => (
            <div key={c._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              <span className="font-mono text-xs text-muted">{c.contractId}</span>
              <span className="font-medium">
                {c.fileUrl ? (
                  <a href={c.fileUrl} target="_blank" rel="noreferrer" className="hover:text-accent">
                    {c.title}
                  </a>
                ) : (
                  c.title
                )}
              </span>
              <Badge>{c.status}</Badge>
              <span className="ml-auto text-xs text-muted">
                {[c.value ? formatMoney(money(c.value), c.currency ?? "INR") : null, c.billingModel ? labelize(c.billingModel) : null, c.startDate || c.endDate ? `${formatDate(c.startDate)} – ${formatDate(c.endDate)}` : null].filter(Boolean).join(" · ")}
              </span>
              {canManage && (
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(c)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="ghost" className="text-danger" disabled={action.busy} onClick={() => remove(c)}>
                    Remove
                  </Button>
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      <ErrorText error={action.error} />
    </div>
  );
}

function ClientUsers({ clientId }: { clientId: string }) {
  const { data, loading, error } = useApi<{ _id: string; name: string; email: string; status: string; isClientAdmin?: boolean; lastLoginAt?: string }[]>(`/clients/${clientId}/users`);
  if (loading) return null;
  if (error) return null;
  return (
    <div>
      <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted">
        <UserCheck className="size-3.5" /> Platform users ({data?.length ?? 0})
      </div>
      {!data?.length ? (
        <div className="text-muted text-sm">No users have logged in via this client yet.</div>
      ) : (
        <div className="divide-y rounded-md border">
          {data.map((u) => (
            <div key={u._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
              <span className="font-medium">{u.name}</span>
              {u.isClientAdmin && <Badge tone="blue">Admin</Badge>}
              <span className="text-xs text-muted">{u.email}</span>
              <span className="ml-auto flex items-center gap-2">
                <Badge>{u.status}</Badge>
                {u.lastLoginAt && <span className="text-xs text-muted">Last login {new Date(u.lastLoginAt).toLocaleDateString()}</span>}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ClientDetail({ id, onEdit, onChanged }: { id: string; onEdit: (c: Client) => void; onChanged: () => void }) {
  const { can } = useAuth();
  const { data, error, loading, reload, setData } = useApi<Client>(`/clients/${id}`);
  const action = useAction();

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorText error={error} />;

  const deactivate = () => {
    if (!confirm(`Deactivate ${data.name}?`)) return;
    action.run(async () => {
      await api(`/clients/${id}/deactivate`, { method: "POST" });
      await reload();
      onChanged();
    });
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className="text-xs text-muted">Company</div>
          <div>{data.companyName || "—"}</div>
        </div>
        <div>
          <div className="text-xs text-muted">Status</div>
          <Badge>{data.status}</Badge>
        </div>
        <div>
          <div className="text-xs text-muted">Email</div>
          <div>{data.email || "—"}</div>
        </div>
        <div>
          <div className="text-xs text-muted">Tax ID</div>
          <div>{data.taxId || "—"}</div>
        </div>
        <div className="sm:col-span-2">
          <div className="text-xs text-muted">Billing address</div>
          <div className="whitespace-pre-wrap">{data.billingAddress || "—"}</div>
        </div>
      </div>
      <div>
        <div className="mb-2 text-xs font-medium text-muted">Contacts</div>
        {!data.contacts?.length ? (
          <div className="text-muted">No contacts</div>
        ) : (
          <div className="divide-y rounded-md border">
            {data.contacts.map((c, i) => (
              <div key={c._id ?? i} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                <span className="font-medium">{c.name}</span>
                {c.title && <span className="text-xs text-muted">{c.title}</span>}
                {c.isPrimary && <Badge tone="blue">Primary</Badge>}
                <span className="ml-auto text-xs text-muted">{[c.email, c.phone].filter(Boolean).join(" · ")}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      {data.contracts !== undefined && <Contracts client={data} onChange={(c) => setData({ ...data, contracts: c.contracts })} />}
      <ClientUsers clientId={id} />
      <div>
        <div className="mb-2 text-xs font-medium text-muted">Projects</div>
        {!data.projects?.length ? (
          <div className="text-muted">No projects</div>
        ) : (
          <div className="divide-y rounded-md border">
            {data.projects.map((p) => (
              <Link key={p._id} href={`/projects/${p._id}`} className="flex items-center gap-3 px-3 py-2 hover:bg-surface-2">
                <span className="font-mono text-xs text-muted">{p.code}</span>
                <span className="flex-1">{p.name}</span>
                <Badge>{p.status}</Badge>
              </Link>
            ))}
          </div>
        )}
      </div>
      <ErrorText error={action.error} />
      {can("client.manage") && (
        <div className="flex justify-end gap-2">
          {data.status === "active" && (data.email || data.contacts?.some((x) => x.email)) && (
            <Button
              variant="secondary"
              disabled={action.busy}
              onClick={() =>
                action.run(async () => {
                  await api(`/clients/${id}/send-invite`, { method: "POST" });
                  await reload();
                  onChanged();
                })
              }
            >
              {data.invitePending ? "Send portal invite" : "Resend portal invite"}
            </Button>
          )}
          <Button variant="secondary" onClick={() => onEdit(data)}>
            Edit
          </Button>
          {data.status === "active" && (
            <Button variant="danger" disabled={action.busy} onClick={deactivate}>
              Deactivate
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export default function ClientsPage() {
  const { can } = useAuth();
  const [status, setStatus] = useState("active");
  const { data, error, loading, reload } = useApi<Client[]>("/clients", { status });
  const [editing, setEditing] = useState<Client | "new" | null>(null);
  const [viewing, setViewing] = useState<Client | null>(null);
  const [importing, setImporting] = useState(false);
  const invites = useAction();
  const [notice, setNotice] = useState<string | null>(null);
  const pending = (data ?? []).filter((c) => c.invitePending && c.status === "active").length;

  const sendPending = () => {
    if (!confirm(`Send the portal welcome email to ${pending} client${pending === 1 ? "" : "s"}?`)) return;
    invites.run(async () => {
      const res = await api<{ clients: number; sent: number; failed: unknown[] }>("/clients/send-invites", { method: "POST" });
      setNotice(`Sent ${res.sent} invite email${res.sent === 1 ? "" : "s"}${res.failed.length ? `, ${res.failed.length} failed` : ""}`);
      reload();
    });
  };

  return (
    <div>
      <PageHeader
        title="Clients"
        description="Companies you deliver service projects for. Onboard clients to grant them passwordless OTP portal access."
        actions={
          <>
            <Select value={status} onChange={(e) => setStatus(e.target.value)} options={["active", "inactive"]} className="w-36" />
            {can("client.manage") && pending > 0 && (
              <Button variant="secondary" disabled={invites.busy} onClick={sendPending}>
                <Mail className="size-4" />
                {invites.busy ? "Sending…" : `Send ${pending} pending invite${pending === 1 ? "" : "s"}`}
              </Button>
            )}
            <ExportButton kind="clients" />
            {can("client.manage") && (
              <Button variant="secondary" onClick={() => setImporting(true)}>
                <Upload className="size-4" />
                Bulk upload
              </Button>
            )}
            {can("client.manage") && <Button variant="accent" onClick={() => setEditing("new")}>+ Onboard client</Button>}
          </>
        }
      />
      <ErrorText error={error ?? invites.error} />
      {notice && <div className="mb-3 rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-xs font-medium">{notice}</div>}
      {loading ? (
        <Spinner />
      ) : (
        <Table head={["Name", "Company", "Email", "Primary contact", "Portal Access", "Status"]} empty={!data?.length}>
          {data?.map((c) => {
            const primary = c.contacts?.find((x) => x.isPrimary) ?? c.contacts?.[0];
            const hasEmail = Boolean(c.email || c.contacts?.some((x) => x.email));
            return (
              <tr key={c._id} className="cursor-pointer hover:bg-surface-2/60" onClick={() => setViewing(c)}>
                <Td className="font-medium">{c.name}</Td>
                <Td>{c.companyName || "—"}</Td>
                <Td className="text-muted">{c.email || "—"}</Td>
                <Td>{primary ? primary.name : "—"}</Td>
                <Td>
                  {hasEmail && c.invitePending ? (
                    <Badge tone="amber" className="text-[11px]">
                      Invite not sent
                    </Badge>
                  ) : hasEmail ? (
                    <Badge tone="green" className="text-[11px] gap-1">
                      <Sparkles className="size-3" /> Passwordless OTP
                    </Badge>
                  ) : (
                    <span className="text-muted text-xs">No email</span>
                  )}
                </Td>
                <Td>
                  <Badge>{c.status}</Badge>
                </Td>
              </tr>
            );
          })}
        </Table>
      )}

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.name ?? "Client"} wide>
        {viewing && (
          <ClientDetail
            id={viewing._id}
            onChanged={reload}
            onEdit={(c) => {
              setViewing(null);
              setEditing(c);
            }}
          />
        )}
      </Modal>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "New client" : "Edit client"} wide>
        {editing && (
          <ClientForm
            client={editing === "new" ? undefined : editing}
            onDone={() => {
              setEditing(null);
              reload();
            }}
          />
        )}
      </Modal>

      <ImportModal kind="clients" open={importing} onClose={() => setImporting(false)} onDone={reload} />
    </div>
  );
}
