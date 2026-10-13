"use client";

import { useState } from "react";
import { Badge, Button, ErrorText, Field, Input, Modal, Select, Spinner, Stat, Table, Td, Textarea, formatDate, toDateInput } from "@/components/ui";
import { api } from "@/lib/api";
import type { Project, Release } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";
import { ProgressBar } from "./overview-tab";

type Readiness = {
  totalItems: number;
  doneItems: number;
  percentComplete: number;
  totalPoints: number;
  donePoints: number;
  openBugs: { total: number; critical: number; major: number };
  blocked: { key: string; title: string }[];
  ready: boolean;
};

export function ReleasesTab({ project }: { project: Project }) {
  const { data, error, loading, reload } = useApi<Release[]>(`/projects/${project._id}/releases`);
  const [editing, setEditing] = useState<Release | "new" | null>(null);
  const [checking, setChecking] = useState<Release | null>(null);
  const action = useAction();

  const transition = (release: Release, step: "approve" | "ship") => {
    if (step === "ship" && !confirm(`Ship ${release.name} ${release.version}?`)) return;
    action.run(async () => {
      await api(`/releases/${release._id}/${step}`, { method: "POST" });
      reload();
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Releases</h2>
        <Button onClick={() => setEditing("new")}>New release</Button>
      </div>
      <ErrorText error={action.error ?? error} />
      {loading && !data ? (
        <Spinner />
      ) : (
        <Table head={["Release", "Version", "Status", "Release date", ""]} empty={data?.length === 0}>
          {data?.map((r) => (
            <tr key={r._id}>
              <Td>
                <div className="font-medium">{r.name}</div>
                {r.description && <div className="line-clamp-1 text-xs text-muted">{r.description}</div>}
              </Td>
              <Td className="font-mono text-xs">{r.version}</Td>
              <Td>
                <Badge tone={r.status === "approved" ? "blue" : undefined}>{r.status}</Badge>
              </Td>
              <Td className="whitespace-nowrap">{formatDate(r.releaseDate)}</Td>
              <Td>
                <div className="flex justify-end gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => setChecking(r)}>
                    Readiness
                  </Button>
                  {["planned", "in_progress"].includes(r.status) && (
                    <Button size="sm" onClick={() => transition(r, "approve")} disabled={action.busy}>
                      Approve
                    </Button>
                  )}
                  {r.status === "approved" && (
                    <Button size="sm" onClick={() => transition(r, "ship")} disabled={action.busy}>
                      Ship
                    </Button>
                  )}
                  {r.status !== "released" && (
                    <Button size="sm" variant="secondary" onClick={() => setEditing(r)}>
                      Edit
                    </Button>
                  )}
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {editing && (
        <ReleaseModal
          project={project}
          release={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
      {checking && <ReadinessModal release={checking} onClose={() => setChecking(null)} />}
    </div>
  );
}

function ReleaseModal({ project, release, onClose, onSaved }: { project: Project; release: Release | null; onClose: () => void; onSaved: () => void }) {
  const { busy, error, run } = useAction();
  const [form, setForm] = useState({
    name: release?.name ?? "",
    version: release?.version ?? "",
    description: release?.description ?? "",
    releaseDate: toDateInput(release?.releaseDate),
    status: release?.status ?? "planned",
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const editableStatus = ["planned", "in_progress", "cancelled"];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const body: Record<string, unknown> = {
        name: form.name,
        version: form.version,
        description: form.description || undefined,
        releaseDate: form.releaseDate || undefined,
      };
      if (release) {
        if (form.status !== release.status && editableStatus.includes(form.status)) body.status = form.status;
        await api(`/releases/${release._id}`, { method: "PATCH", body });
      } else {
        await api(`/projects/${project._id}/releases`, { body });
      }
      onSaved();
    });
  };

  return (
    <Modal open onClose={onClose} title={release ? "Edit release" : "New release"}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Name">
            <Input value={form.name} onChange={set("name")} required autoFocus />
          </Field>
          <Field label="Version">
            <Input value={form.version} onChange={set("version")} placeholder="1.2.0" required />
          </Field>
          <Field label="Release date">
            <Input type="date" value={form.releaseDate} onChange={set("releaseDate")} />
          </Field>
          {release && editableStatus.includes(release.status) ? (
            <Field label="Status">
              <Select value={form.status} onChange={set("status")} options={editableStatus} />
            </Field>
          ) : (
            <div />
          )}
        </div>
        <Field label="Description">
          <Textarea value={form.description} onChange={set("description")} />
        </Field>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function ReadinessModal({ release, onClose }: { release: Release; onClose: () => void }) {
  const { data, error, loading } = useApi<Readiness>(`/releases/${release._id}/readiness`);
  return (
    <Modal open onClose={onClose} title={`${release.name} ${release.version} readiness`} wide>
      {loading ? (
        <Spinner />
      ) : error ? (
        <ErrorText error={error} />
      ) : data ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <Badge tone={data.ready ? "green" : "amber"}>{data.ready ? "Ready to ship" : "Not ready"}</Badge>
            <span className="text-muted tabular-nums">{data.percentComplete}% complete</span>
          </div>
          <ProgressBar percent={data.percentComplete} />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Items done" value={`${data.doneItems}/${data.totalItems}`} />
            <Stat label="Points done" value={`${data.donePoints}/${data.totalPoints}`} />
            <Stat label="Open bugs" value={data.openBugs.total} sub={`${data.openBugs.major} major`} />
            <Stat label="Critical bugs" value={data.openBugs.critical} />
          </div>
          {data.blocked.length > 0 && (
            <div>
              <h3 className="mb-2 font-medium">Blocked items</h3>
              <ul className="space-y-1">
                {data.blocked.map((b) => (
                  <li key={b.key} className="flex gap-2">
                    <span className="font-mono text-xs text-muted">{b.key}</span>
                    <span>{b.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data.totalItems === 0 && <p className="text-muted">No work items are linked to this release yet.</p>}
        </div>
      ) : null}
    </Modal>
  );
}
