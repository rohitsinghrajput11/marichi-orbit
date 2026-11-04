"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge, Button, ErrorText, Select, Spinner, Table, Td, labelize } from "@/components/ui";
import { api, type Paged } from "@/lib/api";
import type { Project, Sprint, WorkItem } from "@/lib/types";
import { useAction, useApi } from "@/lib/use-api";

const LIMIT = 50;

export function BacklogTab({ project }: { project: Project }) {
  const [page, setPage] = useState(1);
  const [type, setType] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [sprintId, setSprintId] = useState("");
  const { data, error, loading, reload } = useApi<Paged<WorkItem>>(`/projects/${project._id}/work-items`, {
    sprintId: "backlog",
    type: type || "user_story,feature,task,bug",
    status: "backlog,todo,in_progress,in_review,blocked",
    sort: "priority",
    page,
    limit: LIMIT,
  });
  const sprints = useApi<Sprint[]>(`/projects/${project._id}/sprints`);
  const action = useAction();
  const items = data?.items ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;
  const openSprints = (sprints.data ?? []).filter((s) => s.status !== "completed");
  const points = items.filter((i) => selected.includes(i._id)).reduce((s, i) => s + (i.storyPoints ?? 0), 0);
  const toggle = (id: string) => setSelected(selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);

  const plan = () =>
    action.run(async () => {
      await api(`/sprints/${sprintId}/items`, { body: { itemIds: selected } });
      setSelected([]);
      reload();
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-medium">Backlog</h2>
          <p className="text-xs text-muted">Items not planned into a sprint, ordered by priority</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            className="w-40"
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setPage(1);
            }}
            options={["user_story", "feature", "task", "bug"]}
            placeholder="All types"
          />
          {openSprints.length > 0 && (
            <>
              <Select className="w-48" value={sprintId} onChange={(e) => setSprintId(e.target.value)} options={openSprints.map((s) => ({ value: s._id, label: `${s.name} (${s.status})` }))} placeholder="Choose sprint" />
              <Button onClick={plan} disabled={action.busy || !sprintId || selected.length === 0}>
                Add {selected.length || ""} to sprint{points ? ` · ${points} pts` : ""}
              </Button>
            </>
          )}
        </div>
      </div>
      <ErrorText error={action.error ?? error} />
      {loading && !data ? (
        <Spinner />
      ) : (
        <Table head={["", "Rank", "Key", "Title", "Type", "Priority", "Status", "Points"]} empty={items.length === 0}>
          {items.map((item, i) => (
            <tr key={item._id} className="hover:bg-surface-2/50">
              <Td className="w-8">
                <input type="checkbox" checked={selected.includes(item._id)} onChange={() => toggle(item._id)} />
              </Td>
              <Td className="text-xs text-muted tabular-nums">{(page - 1) * LIMIT + i + 1}</Td>
              <Td className="font-mono text-xs text-muted">{item.key}</Td>
              <Td>
                <Link href={`/work-items/${item._id}`} className="hover:text-accent">
                  {item.title}
                </Link>
              </Td>
              <Td className="text-muted">{labelize(item.type)}</Td>
              <Td>{item.priority && <Badge>{item.priority}</Badge>}</Td>
              <Td>
                <Badge>{item.status}</Badge>
              </Td>
              <Td className="tabular-nums">{item.storyPoints ?? "—"}</Td>
            </tr>
          ))}
        </Table>
      )}
      {data && data.total > LIMIT && (
        <div className="flex items-center justify-between text-muted">
          <span>
            {data.total} items · page {page} of {pages}
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <Button variant="secondary" size="sm" disabled={page >= pages || loading} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
