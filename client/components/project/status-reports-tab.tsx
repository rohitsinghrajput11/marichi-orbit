"use client";

import { useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import type { Progress, Project, StatusReport } from "@/lib/types";
import { Badge, Button, Card, ErrorText, Field, Modal, Select, Spinner, Table, Td, Textarea, formatDate, formatDateTime } from "@/components/ui";

type Item = { _id?: string; key: string; title: string; dueDate?: string; blockedReason?: string };
type RiskItem = { _id?: string; title: string; severity: string; probability: string; mitigation?: string };
type MilestoneItem = { _id?: string; name: string; dueDate?: string; status: string };
type Snapshot = {
  generatedAt?: string;
  progress?: Progress;
  completed?: Item[];
  upcoming?: Item[];
  overdue?: Item[];
  blocked?: Item[];
  risks?: RiskItem[];
  milestones?: MilestoneItem[];
  budget?: { hours?: { budget: number; approved: number; pending: number; remaining: number; burnPercent: number | null } };
};
type Report = Omit<StatusReport, "snapshot"> & { snapshot?: Snapshot; updatedAt?: string };

export function StatusReportsTab({ project }: { project: Project }) {
  const { me } = useAuth();
  const internal = !me?.user.isExternal;
  const { data, error, loading, reload } = useApi<Report[]>(`/projects/${project._id}/status-reports`);
  const [openId, setOpenId] = useState<string | null>(null);
  const generate = useAction();
  const open = data?.find((r) => r._id === openId) ?? null;

  async function generateWeek() {
    const report = await generate.run(() => api<Report>(`/projects/${project._id}/status-reports`, { method: "POST" }));
    await reload();
    if (report) setOpenId(report._id);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-muted">Weekly status snapshots</div>
        {internal && (
          <Button onClick={generateWeek} disabled={generate.busy}>
            {generate.busy ? "Generating…" : "Generate this week"}
          </Button>
        )}
      </div>
      <ErrorText error={error ?? generate.error} />
      {loading && !data ? (
        <Spinner />
      ) : (
        <Table head={["Week of", "Progress", "Status", "Visibility", "Published", ""]} empty={!data?.length}>
          {data?.map((r) => (
            <tr key={r._id} className="cursor-pointer hover:bg-surface-2/50" onClick={() => setOpenId(r._id)}>
              <Td className="font-medium whitespace-nowrap">{formatDate(r.weekStart)}</Td>
              <Td className="tabular-nums">{r.snapshot?.progress ? `${r.snapshot.progress.percent}% (${r.snapshot.progress.done}/${r.snapshot.progress.total})` : "—"}</Td>
              <Td>
                <Badge tone={r.status === "published" ? "green" : "gray"}>{r.status}</Badge>
              </Td>
              <Td>
                <Badge tone={r.visibility === "shared" ? "blue" : "gray"}>{r.visibility}</Badge>
              </Td>
              <Td className="whitespace-nowrap">{formatDateTime(r.publishedAt)}</Td>
              <Td className="text-right">
                <Button size="sm" variant="ghost">
                  Open
                </Button>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      {open && <ReportModal key={open._id} report={open} editable={internal} onClose={() => setOpenId(null)} onSaved={reload} />}
    </div>
  );
}

function ItemList({ title, items, render, tone }: { title: string; items?: unknown[]; render: (item: never) => ReactNode; tone?: string }) {
  return (
    <Card className="p-4">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="text-sm font-semibold">{title}</h4>
        <Badge tone={items?.length ? tone : "gray"}>{String(items?.length ?? 0)}</Badge>
      </div>
      {items?.length ? (
        <ul className="flex flex-col gap-1.5">
          {items.map((item, i) => (
            <li key={i}>{render(item as never)}</li>
          ))}
        </ul>
      ) : (
        <div className="text-xs text-muted">None</div>
      )}
    </Card>
  );
}

function ItemRow({ item, extra }: { item: Item; extra?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <span>
        <span className="text-muted">{item.key}</span> {item.title}
      </span>
      {extra && <span className="shrink-0 text-xs text-muted">{extra}</span>}
    </div>
  );
}

function ReportModal({ report, editable, onClose, onSaved }: { report: Report; editable: boolean; onClose: () => void; onSaved: () => void }) {
  const [summary, setSummary] = useState(report.summary ?? "");
  const [visibility, setVisibility] = useState(report.visibility);
  const { busy, error, run } = useAction();
  const s = report.snapshot ?? {};
  const progress = s.progress;
  const hours = s.budget?.hours;

  async function save(publish: boolean) {
    const ok = await run(async () => {
      await api(`/status-reports/${report._id}`, { method: "PATCH", body: { summary, visibility, ...(publish ? { publish: true } : {}) } });
      return true;
    });
    if (ok) onSaved();
  }

  return (
    <Modal open onClose={onClose} title={`Status report · week of ${formatDate(report.weekStart)}`} wide>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <Badge tone={report.status === "published" ? "green" : "gray"}>{report.status}</Badge>
          <Badge tone={report.visibility === "shared" ? "blue" : "gray"}>{report.visibility}</Badge>
          {s.generatedAt && <span>Generated {formatDateTime(s.generatedAt)}</span>}
          {report.publishedAt && <span>· Published {formatDateTime(report.publishedAt)}</span>}
        </div>

        {progress && (
          <Card className="p-4">
            <div className="mb-2 flex justify-between text-sm">
              <span className="font-semibold">Progress</span>
              <span className="tabular-nums">{progress.percent}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-primary" style={{ width: `${progress.percent}%` }} />
            </div>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
              <span>
                {progress.done}/{progress.total} done
              </span>
              <span className={progress.overdue ? "text-danger" : undefined}>{progress.overdue} overdue</span>
              <span className={progress.blocked ? "text-danger" : undefined}>{progress.blocked} blocked</span>
            </div>
          </Card>
        )}

        {hours && (
          <Card className="p-4">
            <div className="mb-2 text-sm font-semibold">Budget hours</div>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
              <div>
                <div className="text-xs text-muted">Budget</div>
                {hours.budget}h
              </div>
              <div>
                <div className="text-xs text-muted">Approved</div>
                {hours.approved}h
              </div>
              <div>
                <div className="text-xs text-muted">Pending</div>
                {hours.pending}h
              </div>
              <div>
                <div className="text-xs text-muted">Remaining</div>
                <span className={hours.remaining < 0 ? "text-danger" : undefined}>{hours.remaining}h</span>
              </div>
              <div>
                <div className="text-xs text-muted">Burn</div>
                {hours.burnPercent === null ? "—" : `${hours.burnPercent}%`}
              </div>
            </div>
          </Card>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <ItemList title="Completed last week" items={s.completed} tone="green" render={(item: Item) => <ItemRow item={item} />} />
          <ItemList title="Due next week" items={s.upcoming} tone="blue" render={(item: Item) => <ItemRow item={item} extra={formatDate(item.dueDate)} />} />
          {s.overdue && <ItemList title="Overdue" items={s.overdue} tone="red" render={(item: Item) => <ItemRow item={item} extra={formatDate(item.dueDate)} />} />}
          {s.blocked && (
            <ItemList
              title="Blocked"
              items={s.blocked}
              tone="red"
              render={(item: Item) => (
                <div>
                  <ItemRow item={item} />
                  {item.blockedReason && <div className="text-xs text-muted">{item.blockedReason}</div>}
                </div>
              )}
            />
          )}
          {s.risks && (
            <ItemList
              title="Open risks"
              items={s.risks}
              tone="amber"
              render={(risk: RiskItem) => (
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span>{risk.title}</span>
                    <span className="flex shrink-0 gap-1">
                      <Badge>{risk.severity}</Badge>
                    </span>
                  </div>
                  {risk.mitigation && <div className="text-xs text-muted">{risk.mitigation}</div>}
                </div>
              )}
            />
          )}
          <ItemList
            title="Milestones"
            items={s.milestones}
            tone="blue"
            render={(m: MilestoneItem) => (
              <div className="flex items-center justify-between gap-2">
                <span>{m.name}</span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-muted">
                  {formatDate(m.dueDate)}
                  <Badge>{m.status}</Badge>
                </span>
              </div>
            )}
          />
        </div>

        {editable ? (
          <div className="flex flex-col gap-4 border-t pt-4">
            <Field label="Summary">
              <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={6} placeholder="Highlights, decisions, asks for this week…" />
            </Field>
            <div className="w-48">
              <Field label="Visibility">
                <Select value={visibility} onChange={(e) => setVisibility(e.target.value)} options={["internal", "shared"]} />
              </Field>
            </div>
            <ErrorText error={error} />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => save(false)} disabled={busy}>
                {busy ? "Saving…" : "Save"}
              </Button>
              {report.status !== "published" && (
                <Button onClick={() => save(true)} disabled={busy}>
                  Publish
                </Button>
              )}
            </div>
          </div>
        ) : (
          report.summary && (
            <div className="border-t pt-4">
              <div className="mb-1 text-xs font-medium text-muted">Summary</div>
              <p className="whitespace-pre-wrap">{report.summary}</p>
            </div>
          )
        )}
      </div>
    </Modal>
  );
}
