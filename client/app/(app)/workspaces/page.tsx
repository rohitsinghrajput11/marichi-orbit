"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Card, Empty, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, labelize } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import type { Workspace } from "@/lib/types";

const TYPES = ["business_unit", "product_line", "client_portfolio", "other"];

function WorkspaceForm({ workspace, onDone }: { workspace?: Workspace; onDone: () => void }) {
  const { can } = useAuth();
  const [name, setName] = useState(workspace?.name ?? "");
  const [description, setDescription] = useState(workspace?.description ?? "");
  const [type, setType] = useState(workspace?.type ?? "business_unit");
  const [financeVisible, setFinanceVisible] = useState(!!workspace?.financeVisibleToProgramManager);
  const { busy, error, run } = useAction();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const body: Record<string, unknown> = { name, description, type };
      if (workspace) {
        if (can("rate.manage")) body.financeVisibleToProgramManager = financeVisible;
        await api(`/workspaces/${workspace._id}`, { method: "PATCH", body });
      } else {
        await api("/workspaces", { body });
      }
      onDone();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Name">
        <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      </Field>
      <Field label="Type">
        <Select value={type} onChange={(e) => setType(e.target.value)} options={TYPES} />
      </Field>
      <Field label="Description">
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      {workspace && can("rate.manage") && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={financeVisible} onChange={(e) => setFinanceVisible(e.target.checked)} />
          Finance visible to program managers
        </label>
      )}
      <ErrorText error={error} />
      <div className="flex justify-end gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : workspace ? "Save changes" : "Create workspace"}
        </Button>
      </div>
    </form>
  );
}

function WorkspaceDetail({ id, onEdit, onChanged }: { id: string; onEdit: (w: Workspace) => void; onChanged: () => void }) {
  const { can } = useAuth();
  const { data, error, loading, reload } = useApi<Workspace>(`/workspaces/${id}`);
  const action = useAction();

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorText error={error} />;

  const toggle = () =>
    action.run(async () => {
      await api(`/workspaces/${id}/${data.status === "active" ? "archive" : "restore"}`, { method: "POST" });
      await reload();
      onChanged();
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="blue">{labelize(data.type)}</Badge>
        <Badge>{data.status}</Badge>
        {data.financeVisibleToProgramManager && <Badge tone="gray">Finance visible to PMs</Badge>}
      </div>
      {data.description ? <p className="whitespace-pre-wrap">{data.description}</p> : <p className="text-muted">No description.</p>}
      <div className="rounded-md bg-surface-2 p-3">
        <div className="text-xs text-muted">Projects</div>
        <div className="text-xl font-semibold tabular-nums">{data.projectCount ?? 0}</div>
      </div>
      <ErrorText error={action.error} />
      <div className="flex flex-wrap justify-between gap-2">
        <Link href="/projects" className="inline-flex h-9 items-center gap-1.5 font-medium text-foreground hover:text-accent">
          View projects <ArrowRight className="size-4" />
        </Link>
        {can("workspace.manage") && (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => onEdit(data)}>
              Edit
            </Button>
            <Button variant={data.status === "active" ? "danger" : "secondary"} disabled={action.busy} onClick={toggle}>
              {data.status === "active" ? "Archive" : "Restore"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function WorkspacesPage() {
  const { can, me, reload: reloadAuth } = useAuth();
  const [status, setStatus] = useState("active");
  const { data, error, loading, reload } = useApi<Workspace[]>("/workspaces", { status });
  const [editing, setEditing] = useState<Workspace | "new" | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const canCreateFirstWorkspace = !!me && !me.user.isExternal && status === "active" && !data?.length;
  const canManageWorkspace = can("workspace.manage") || canCreateFirstWorkspace;

  return (
    <div>
      <PageHeader
        title="Workspaces"
        description="Group projects by business unit, product line or client portfolio."
        actions={
          <>
            <Select value={status} onChange={(e) => setStatus(e.target.value)} options={["active", "archived"]} className="w-36" />
            {canManageWorkspace && <Button onClick={() => setEditing("new")}>{canCreateFirstWorkspace ? "Create workspace" : "New workspace"}</Button>}
          </>
        }
      />
      <ErrorText error={error} />
      {loading ? (
        <Spinner />
      ) : !data?.length ? (
        <Card>
          <Empty text={status === "active" ? "No workspaces yet. Create one to start organizing projects." : "No archived workspaces"} />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((w) => (
            <button key={w._id} onClick={() => setViewing(w._id)} className="cursor-pointer text-left">
              <Card className="h-full p-4 transition-colors hover:border-accent/50">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-medium">{w.name}</div>
                  <Badge>{w.status}</Badge>
                </div>
                <div className="mt-1 text-xs text-muted">{labelize(w.type)}</div>
                <p className="mt-3 line-clamp-3 text-muted">{w.description || "No description"}</p>
              </Card>
            </button>
          ))}
        </div>
      )}

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={data?.find((w) => w._id === viewing)?.name ?? "Workspace"}>
        {viewing && (
          <WorkspaceDetail
            id={viewing}
            onChanged={reload}
            onEdit={(w) => {
              setViewing(null);
              setEditing(w);
            }}
          />
        )}
      </Modal>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "New workspace" : "Edit workspace"}>
        {editing && (
          <WorkspaceForm
            workspace={editing === "new" ? undefined : editing}
            onDone={() => {
              setEditing(null);
              reload();
              reloadAuth();
            }}
          />
        )}
      </Modal>
    </div>
  );
}
