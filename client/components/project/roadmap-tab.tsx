"use client";

import Link from "next/link";
import { Badge, Card, Empty, ErrorText, Spinner, formatDate } from "@/components/ui";
import type { Project } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { ProgressBar } from "./overview-tab";

type Epic = {
  _id: string;
  key: string;
  title: string;
  status: string;
  priority?: string;
  dueDate?: string;
  releaseId?: string;
  progress: { total: number; done: number; points: number; donePoints: number; percent: number };
};

type Roadmap = {
  targetQuarter?: string;
  themes: { title: string; description?: string; quarter?: string; status?: string }[];
  releases: { _id: string; name: string; version: string; status: string; releaseDate?: string }[];
  epics: Epic[];
};

const UNSCHEDULED = "Unscheduled";

function quarterOf(date?: string) {
  if (!date) return null;
  const d = new Date(date);
  return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
}

export function RoadmapTab({ project }: { project: Project }) {
  const { data, error, loading } = useApi<Roadmap>(`/projects/${project._id}/roadmap`);

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorText error={error} />;
  if (!data) return null;

  const releaseDate = new Map(data.releases.map((r) => [r._id, r.releaseDate]));
  const epicQuarter = (e: Epic) => quarterOf(e.dueDate) ?? quarterOf(e.releaseId ? releaseDate.get(e.releaseId) : undefined) ?? UNSCHEDULED;
  const quarters = new Set<string>();
  data.releases.forEach((r) => quarters.add(quarterOf(r.releaseDate) ?? UNSCHEDULED));
  data.epics.forEach((e) => quarters.add(epicQuarter(e)));
  data.themes.forEach((t) => quarters.add(t.quarter || UNSCHEDULED));
  const ordered = [...quarters].sort((a, b) => (a === UNSCHEDULED ? 1 : b === UNSCHEDULED ? -1 : a.localeCompare(b)));
  const releaseName = (id?: string) => data.releases.find((r) => r._id === id)?.version;

  if (ordered.length === 0) return <Empty text="No releases, epics or roadmap themes yet" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-medium">Roadmap</h2>
        {data.targetQuarter && <span className="text-xs text-muted">Target quarter {data.targetQuarter}</span>}
      </div>
      <div className="space-y-4 border-l-2 border-surface-2 pl-4">
        {ordered.map((quarter) => {
          const releases = data.releases.filter((r) => (quarterOf(r.releaseDate) ?? UNSCHEDULED) === quarter);
          const epics = data.epics.filter((e) => epicQuarter(e) === quarter);
          const themes = data.themes.filter((t) => (t.quarter || UNSCHEDULED) === quarter);
          return (
            <div key={quarter} className="relative">
              <span className={`absolute top-1.5 -left-[23px] h-3 w-3 rounded-full ${quarter === data.targetQuarter ? "bg-accent" : "bg-surface-2"}`} />
              <h3 className="mb-2 font-semibold">{quarter}</h3>
              <div className="space-y-2">
                {themes.map((t, i) => (
                  <Card key={`theme-${i}`} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <div>
                      <div className="font-medium">{t.title}</div>
                      {t.description && <div className="line-clamp-1 text-xs text-muted">{t.description}</div>}
                    </div>
                    <Badge>{t.status ?? "planned"}</Badge>
                  </Card>
                ))}
                {releases.map((r) => (
                  <Card key={r._id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <Badge tone="blue">release</Badge>
                      <span className="font-medium">
                        {r.name} <span className="font-mono text-xs text-muted">{r.version}</span>
                      </span>
                    </div>
                    <span className="flex items-center gap-2 text-xs text-muted">
                      {formatDate(r.releaseDate)} <Badge>{r.status}</Badge>
                    </span>
                  </Card>
                ))}
                {epics.map((e) => (
                  <Card key={e._id} className="px-4 py-2.5">
                    <div className="mb-1.5 flex items-center justify-between gap-3">
                      <Link href={`/work-items/${e._id}`} className="truncate hover:text-accent">
                        <span className="font-mono text-xs text-muted">{e.key}</span> <span className="font-medium">{e.title}</span>
                      </Link>
                      <span className="flex shrink-0 items-center gap-2 text-xs text-muted">
                        {releaseName(e.releaseId) && <span className="font-mono">{releaseName(e.releaseId)}</span>}
                        {formatDate(e.dueDate)} <Badge>{e.status}</Badge>
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <ProgressBar percent={e.progress.percent} />
                      <span className="shrink-0 text-xs text-muted tabular-nums">
                        {e.progress.done}/{e.progress.total} items{e.progress.points > 0 ? ` · ${e.progress.donePoints}/${e.progress.points} pts` : ""} · {e.progress.percent}%
                      </span>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
