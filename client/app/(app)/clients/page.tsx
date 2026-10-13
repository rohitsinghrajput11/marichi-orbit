"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Button, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import type { Client, Contact } from "@/lib/types";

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
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name">
          <Input value={form.name} onChange={set("name")} required autoFocus />
        </Field>
        <Field label="Company name">
          <Input value={form.companyName} onChange={set("companyName")} />
        </Field>
        <Field label="Email">
          <Input type="email" value={form.email} onChange={set("email")} />
        </Field>
        <Field label="Tax ID">
          <Input value={form.taxId} onChange={set("taxId")} />
        </Field>
      </div>
      <Field label="Billing address">
        <Textarea value={form.billingAddress} onChange={set("billingAddress")} rows={2} />
      </Field>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-muted">Contacts</span>
          <Button type="button" size="sm" variant="secondary" onClick={() => setContacts([...contacts, { name: "", isPrimary: contacts.length === 0 }])}>
            Add contact
          </Button>
        </div>
        {contacts.length === 0 && <div className="rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted">No contacts</div>}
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
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : client ? "Save changes" : "Create client"}
        </Button>
      </div>
    </form>
  );
}

function ClientDetail({ id, onEdit, onChanged }: { id: string; onEdit: (c: Client) => void; onChanged: () => void }) {
  const { can } = useAuth();
  const { data, error, loading, reload } = useApi<Client>(`/clients/${id}`);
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

  return (
    <div>
      <PageHeader
        title="Clients"
        description="Companies you deliver service projects for."
        actions={
          <>
            <Select value={status} onChange={(e) => setStatus(e.target.value)} options={["active", "inactive"]} className="w-36" />
            {can("client.manage") && <Button onClick={() => setEditing("new")}>New client</Button>}
          </>
        }
      />
      <ErrorText error={error} />
      {loading ? (
        <Spinner />
      ) : (
        <Table head={["Name", "Company", "Email", "Primary contact", "Status"]} empty={!data?.length}>
          {data?.map((c) => {
            const primary = c.contacts?.find((x) => x.isPrimary) ?? c.contacts?.[0];
            return (
              <tr key={c._id} className="cursor-pointer hover:bg-surface-2/60" onClick={() => setViewing(c)}>
                <Td className="font-medium">{c.name}</Td>
                <Td>{c.companyName || "—"}</Td>
                <Td className="text-muted">{c.email || "—"}</Td>
                <Td>{primary ? primary.name : "—"}</Td>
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
    </div>
  );
}
