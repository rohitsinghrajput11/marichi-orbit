"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Badge, Button, Card, ErrorText, Input, PageHeader, Spinner, labelize } from "@/components/ui";
import { download } from "@/lib/api";
import { useApi } from "@/lib/use-api";

type Results = {
  projects: { _id: string; code: string; name: string }[];
  workItems: { _id: string; key: string; title: string; status: string; type: string; projectCode: string }[];
  comments: { _id: string; content: string; workItemId: string; createdAt: string; projectCode: string }[];
  files: { _id: string; fileName: string; workItemId?: string; size: number; projectCode: string }[];
};

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <div>
      <h2 className="mb-2 text-xs font-medium tracking-wide text-muted uppercase">
        {title} · {count}
      </h2>
      <Card className="divide-y">{children}</Card>
    </div>
  );
}

export function SearchResults() {
  const router = useRouter();
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  const [text, setText] = useState(q);
  const [prevQ, setPrevQ] = useState(q);
  if (prevQ !== q) {
    setPrevQ(q);
    setText(q);
  }
  const valid = q.trim().length >= 2;
  const { data, error, loading } = useApi<Results>(valid ? "/search" : null, { q: q.trim() });

  const total = data ? data.projects.length + data.workItems.length + data.comments.length + data.files.length : 0;

  return (
    <div>
      <PageHeader title="Search" description={valid && data ? `${total} result${total === 1 ? "" : "s"} for “${q}”` : "Find projects, work items, comments and files."} />
      <form
        className="mb-6 flex max-w-xl gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          router.replace(`/search?q=${encodeURIComponent(text.trim())}`);
        }}
      >
        <Input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Search…" maxLength={100} />
        <Button disabled={text.trim().length < 2}>Search</Button>
      </form>
      <ErrorText error={error} />
      {!valid ? (
        <p className="text-muted">Type at least 2 characters.</p>
      ) : loading && !data ? (
        <Spinner />
      ) : data && total === 0 ? (
        <p className="text-muted">No results for “{q}”.</p>
      ) : (
        data && (
          <div className="space-y-6">
            <Section title="Projects" count={data.projects.length}>
              {data.projects.map((p) => (
                <Link key={p._id} href={`/projects/${p._id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
                  <span className="font-mono text-xs text-accent">{p.code}</span>
                  <span className="font-medium">{p.name}</span>
                </Link>
              ))}
            </Section>
            <Section title="Work items" count={data.workItems.length}>
              {data.workItems.map((w) => (
                <Link key={w._id} href={`/work-items/${w._id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-2">
                  <span className="font-mono text-xs text-accent">{w.key}</span>
                  <span className="min-w-0 flex-1 truncate">{w.title}</span>
                  <span className="text-xs text-muted">{labelize(w.type)}</span>
                  <Badge>{w.status}</Badge>
                </Link>
              ))}
            </Section>
            <Section title="Comments" count={data.comments.length}>
              {data.comments.map((c) => (
                <Link key={c._id} href={`/work-items/${c.workItemId}`} className="block px-4 py-2.5 hover:bg-surface-2">
                  <div className="line-clamp-2">{c.content}</div>
                  <div className="mt-0.5 text-xs text-muted">{c.projectCode}</div>
                </Link>
              ))}
            </Section>
            <Section title="Files" count={data.files.length}>
              {data.files.map((f) => (
                <div key={f._id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="text-xs text-muted">{f.projectCode}</span>
                  {f.workItemId ? (
                    <Link href={`/work-items/${f.workItemId}`} className="min-w-0 flex-1 truncate hover:underline">
                      {f.fileName}
                    </Link>
                  ) : (
                    <span className="min-w-0 flex-1 truncate">{f.fileName}</span>
                  )}
                  <span className="text-xs text-muted">{(f.size / 1024).toFixed(1)} KB</span>
                  <Button size="sm" variant="secondary" onClick={() => download(`/attachments/${f._id}/download`, f.fileName).catch(() => { })}>
                    Download
                  </Button>
                </div>
              ))}
            </Section>
          </div>
        )
      )}
    </div>
  );
}
