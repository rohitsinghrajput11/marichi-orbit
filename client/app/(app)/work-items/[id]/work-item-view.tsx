"use client";

import { ArrowLeft, Check, ChevronDown, Play, SmilePlus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useRef, useState } from "react";
import { Badge, Button, Card, ConfirmModal, Empty, ErrorText, Field, Input, InputModal, Modal, Select, Spinner, Tabs, Textarea, cn, formatDate, formatDateTime, labelize, localToday, toast, toDateInput } from "@/components/ui";
import { api, download, type Paged } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";
import { PRIORITIES, WORK_ITEM_STATUSES, type Attachment, type Comment, type Ref, type TimeLog, type User, type WorkItem } from "@/lib/types";

type FieldDef = { key: string; label: string; type: string; options?: string[]; required?: boolean };
type Detail = WorkItem & { watcherIds?: string[]; archivedAt?: string; convertedToId?: string; clientDecision?: string; customFields?: Record<string, unknown>; customFieldDefs?: FieldDef[]; milestoneId?: string | Ref | null };
type Person = { _id: string; name: string; email?: string };
type CommentRow = Comment & { mentionIds?: Ref[] };
type ProjectRow = { _id: string; name: string; code: string; type: string };
type CheckItem = { text: string; done: boolean };
type MemberRow = { userId?: (Ref & { email?: string }) | string | null; user?: { _id?: string; name?: string; email?: string } };
type Activity = { kind: "change" | "comment"; at: string; actor?: Ref; action?: string; changes?: { field: string; oldValue: unknown; newValue: unknown }[]; content?: string; visibility?: string };
type Review = { _id: string; submittedBy?: Ref; decidedBy?: Ref; note?: string; decision: string; reason?: string; decidedAt?: string; createdAt: string };
type SearchItem = { _id: string; key: string; title: string; status: string };

const SEVERITIES = ["critical", "major", "minor", "trivial"];
const TOOLS = [
  { label: "B", title: "Bold", className: "font-bold", before: "**", after: "**", fallback: "bold" },
  { label: "I", title: "Italic", className: "italic", before: "*", after: "*", fallback: "italic" },
  { label: "</>", title: "Code", className: "font-mono", before: "`", after: "`", fallback: "code" },
  { label: "Link", title: "Link", className: "", before: "[", after: "](https://)", fallback: "text" },
];
const EMOJIS = ["👍", "🎉", "❤️", "😄", "🚀", "👀", "✅", "👎"];

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function inlineMarkdown(text: string, names: string[]) {
  const codes: string[] = [];
  let html = text
    .replace(/`([^`]+)`/g, (_, code: string) => `\u0000${codes.push(code) - 1}\u0000`)
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="text-accent underline">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\s](?:[^*]*[^*\s])?)\*/g, "<em>$1</em>")
    .replace(/(^|[\s(])_([^_\s](?:[^_]*[^_\s])?)_(?=$|[\s).,!?:;])/g, "$1<em>$2</em>");
  for (const name of names) html = html.split(`@${name}`).join(`<span class="rounded bg-accent/10 px-0.5 font-medium text-accent">@${name}</span>`);
  return html.replace(/\u0000(\d+)\u0000/g, (_, i: string) => `<code class="rounded bg-surface-2 px-1 font-mono text-xs">${codes[Number(i)]}</code>`);
}

function renderMarkdown(text: string, names: string[] = []) {
  const escaped = names.map(escapeHtml).sort((a, b) => b.length - a.length);
  let html = "";
  let list = "";
  for (const line of escapeHtml(text).split("\n")) {
    const m = line.match(/^\s*([-*]|\d+\.)\s+(.*)$/);
    const kind = m ? (m[1].endsWith(".") ? "ol" : "ul") : "";
    if (list && kind !== list) {
      html += `</${list}>`;
      list = "";
    }
    if (m) {
      if (!list) html += kind === "ol" ? '<ol class="list-decimal pl-5">' : '<ul class="list-disc pl-5">';
      list = kind;
      html += `<li>${inlineMarkdown(m[2], escaped)}</li>`;
    } else html += `${inlineMarkdown(line, escaped)}<br>`;
  }
  if (list) html += `</${list}>`;
  return html.replace(/<br>$/, "");
}

function Markdown({ text, names, className }: { text: string; names?: string[]; className?: string }) {
  return <div className={cn("break-words", className)} dangerouslySetInnerHTML={{ __html: renderMarkdown(text, names) }} />;
}

function MarkdownEditor({ value, onChange, people, onMention, rows, placeholder, maxLength, autoFocus }: { value: string; onChange: (v: string) => void; people?: Person[]; onMention?: (p: Person) => void; rows?: number; placeholder?: string; maxLength?: number; autoFocus?: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState<string | null>(null);
  const matches = query === null || !people ? [] : people.filter((p) => p.name.toLowerCase().includes(query.toLowerCase())).slice(0, 6);
  const area = () => wrap.current?.querySelector("textarea");

  const replace = (start: number, end: number, text: string, cursor: number) => {
    onChange(value.slice(0, start) + text + value.slice(end));
    requestAnimationFrame(() => {
      const el = area();
      el?.focus();
      el?.setSelectionRange(start + cursor, start + cursor);
    });
  };

  const wrapWith = (before: string, after: string, fallback: string) => {
    const el = area();
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || fallback;
    replace(start, end, before + selected + after, before.length + selected.length + after.length);
  };

  const detect = (text: string, caret: number) => {
    const m = people ? text.slice(0, caret).match(/(^|\s)@([^\s@]{0,30})$/) : null;
    setQuery(m ? m[2] : null);
  };

  const pick = (p: Person) => {
    const caret = area()?.selectionStart ?? value.length;
    const start = value.slice(0, caret).lastIndexOf("@");
    const text = `@${p.name} `;
    replace(start, caret, text, text.length);
    setQuery(null);
    onMention?.(p);
  };

  return (
    <div ref={wrap} className="relative">
      <div className="mb-1 flex items-center gap-1">
        {TOOLS.map((t) => (
          <button key={t.title} type="button" title={t.title} onClick={() => wrapWith(t.before, t.after, t.fallback)} className={cn("cursor-pointer rounded px-2 py-0.5 text-xs text-muted hover:bg-surface-2 hover:text-foreground", t.className)}>
            {t.label}
          </button>
        ))}
        <span className="ml-auto text-xs text-muted">Markdown supported{people ? " · @ to mention" : ""}</span>
      </div>
      <Textarea
        rows={rows}
        autoFocus={autoFocus}
        placeholder={placeholder}
        maxLength={maxLength}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          detect(e.target.value, e.target.selectionStart);
        }}
        onKeyDown={(e) => {
          if (query === null) return;
          if (e.key === "Escape") setQuery(null);
          if ((e.key === "Enter" || e.key === "Tab") && matches.length) {
            e.preventDefault();
            pick(matches[0]);
          }
        }}
        onBlur={() => setTimeout(() => setQuery(null), 150)}
      />
      {matches.length > 0 && (
        <div className="absolute left-0 z-20 mt-1 w-64 overflow-hidden rounded-md border bg-surface shadow-lg">
          {matches.map((p) => (
            <button key={p._id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)} className="block w-full cursor-pointer px-3 py-1.5 text-left hover:bg-surface-2">
              {p.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const CHILD_TYPES: Record<string, string[]> = {
  epic: ["user_story", "feature", "task"],
  user_story: ["task", "bug"],
  feature: ["task", "bug"],
  task: ["subtask"],
  bug: ["subtask"],
  deliverable: ["task", "bug"],
};

function idOf(value: unknown) {
  if (!value) return "";
  if (typeof value === "string") return value;
  return (value as Ref)._id ?? "";
}

function today() {
  return localToday();
}

function usePeople(projectId?: string) {
  const [people, setPeople] = useState<Person[]>([]);
  useEffect(() => {
    if (!projectId) return;
    let alive = true;
    (async () => {
      let list: Person[] = [];
      try {
        const members = await api<MemberRow[]>(`/projects/${projectId}/members`);
        for (const m of members) {
          const u = m.userId && typeof m.userId === "object" ? m.userId : m.user;
          if (u?._id) list.push({ _id: u._id, name: u.name ?? "—", email: u.email });
        }
      } catch {}
      if (list.length === 0) {
        try {
          const res = await api<Paged<User>>("/users", { query: { limit: 500 } });
          list = res.items.map((u) => ({ _id: u._id, name: u.name, email: u.email }));
        } catch {}
      }
      const unique = list.filter((p, i) => list.findIndex((q) => q._id === p._id) === i).sort((a, b) => a.name.localeCompare(b.name));
      if (alive) setPeople(unique);
    })();
    return () => {
      alive = false;
    };
  }, [projectId]);
  return people;
}

export function BlockedModal({ open, onClose, onConfirm, people, busy }: { open: boolean; onClose: () => void; onConfirm: (reason: string, blockedByUserId?: string, blockedByEmail?: string, blockedByName?: string) => void; people?: Person[]; busy?: boolean }) {
  const [reason, setReason] = useState("");
  const [blockedByUserId, setBlockedByUserId] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");

  const handleSelect = (userId: string) => {
    setBlockedByUserId(userId);
    const p = people?.find((x) => x._id === userId);
    if (p) {
      setName(p.name);
      if (p.email) setEmail(p.email);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Mark as blocked">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(reason.trim(), blockedByUserId || undefined, email.trim() || undefined, name.trim() || undefined);
          setReason("");
          setBlockedByUserId("");
          setEmail("");
          setName("");
        }}
      >
        <Field label="What is blocking this item?">
          <Textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={1000} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Person who can resolve it (optional)">
            <Select
              value={blockedByUserId}
              onChange={(e) => handleSelect(e.target.value)}
              options={[{ value: "", label: "Choose a person..." }, ...(people ?? []).map((p) => ({ value: p._id, label: p.email ? `${p.name} (${p.email})` : p.name }))]}
            />
          </Field>
          <Field label="Person's name (optional)">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. John Doe" />
          </Field>
        </div>
        <Field label="Person's email address" hint="We will email this person alerting them to resolve the blocker">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="colleague@example.com" />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" disabled={busy || !reason.trim()}>
            {busy ? "Blocking…" : "Block item & send email"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function CompleteModal({ open, onClose, onConfirm, busy }: { open: boolean; onClose: () => void; onConfirm: (file?: File, note?: string) => void; busy?: boolean }) {
  const [file, setFile] = useState<File>();
  const [note, setNote] = useState("");
  return (
    <Modal open={open} onClose={onClose} title="Complete client work item">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onConfirm(file, note.trim() || undefined); }}>
        <p className="text-sm text-muted">The client will be notified when this item is marked done. Attach deliverables and provide notes for the client.</p>
        <Field label="Deliverable note for client (optional)">
          <Textarea rows={3} placeholder="Notes, instructions or deliverable summary..." value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <Field label="Attachment (optional)" hint="It will be shared with the client">
          <Input type="file" onChange={(e) => setFile(e.target.files?.[0])} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={busy}>{busy ? "Completing…" : "Complete and notify client"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function WorkItemView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { me } = useAuth();
  const { data: item, error, loading, reload } = useApi<Detail>(`/work-items/${id}`);
  const action = useAction();
  const people = usePeople(item?.projectId);
  const [tab, setTab] = useState("comments");
  const [menu, setMenu] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [converting, setConverting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [moving, setMoving] = useState(false);
  const [editingDescription, setEditingDescription] = useState(false);
  const [description, setDescription] = useState("");
  const [rejectingDeliverable, setRejectingDeliverable] = useState(false);
  const [archiveConfirm, setArchiveConfirm] = useState(false);
  const reviews = useApi<Review[]>(item?.type === "deliverable" ? `/deliverables/${id}/reviews` : null);
  const clients = useApi<{ _id: string; name: string }[]>(item ? "/clients" : null);

  if (loading && !item) return <Spinner />;
  if (!item) return <ErrorText error={error ?? "Work item not found"} />;

  const external = !!me?.user.isExternal;
  const archived = !!item.archivedAt;
  const readOnly = archived || (external && item.type !== "client_request");
  const awaitingClient = external && item.type === "deliverable" && item.status === "submitted_to_client";
  const decide = (decision: "accepted" | "rejected") => {
    if (decision === "rejected") { setRejectingDeliverable(true); return; }
    action.run(async () => {
      await api(`/deliverables/${id}/decision`, { body: { decision } });
      await Promise.all([reload(), reviews.reload()]);
      toast("Deliverable accepted");
    });
  };
  const doReject = (reason: string) =>
    action.run(async () => {
      await api(`/deliverables/${id}/decision`, { body: { decision: "rejected", reason: reason.trim() || undefined } });
      await Promise.all([reload(), reviews.reload()]);
      toast("Feedback submitted");
    });
  const watching = !!item.watcherIds?.some((w) => w === me?.user._id);
  const childTypes = CHILD_TYPES[item.type] ?? [];

  const save = (patch: Record<string, unknown>) =>
    action.run(async () => {
      await api(`/work-items/${id}`, { method: "PATCH", body: patch });
      await reload();
    });

  const complete = (file?: File, note?: string) =>
    action.run(async () => {
      let deliverableAttachmentId: string | undefined;
      if (file) {
        const form = new FormData();
        form.append("projectId", item.projectId);
        form.append("workItemId", item._id);
        form.append("visibility", "shared");
        form.append("file", file);
        const att = await api<{ _id: string }>("/attachments", { body: form });
        deliverableAttachmentId = att._id;
      }
      await api(`/work-items/${id}`, { method: "PATCH", body: { status: "done", clientDeliverableNote: note, deliverableAttachmentId } });
      setCompleting(false);
      await reload();
    });

  const post = (path: string, after?: (res: { _id?: string }) => void) =>
    action.run(async () => {
      setMenu(false);
      const res = await api<{ _id?: string }>(path, { method: "POST", body: {} });
      if (after) after(res);
      else await reload();
    });

  const actions = [
    { label: watching ? "Unwatch" : "Watch", onClick: () => post(`/work-items/${id}/${watching ? "unwatch" : "watch"}`) },
    ...(external ? [] : [{ label: "Duplicate", onClick: () => post(`/work-items/${id}/duplicate`, (res) => res._id && router.push(`/work-items/${res._id}`)) }]),
    ...(external || archived ? [] : [{ label: "Move to project…", onClick: () => (setMenu(false), setMoving(true)) }]),
    ...(item.type === "client_request" && !item.convertedToId && !external ? [{ label: "Convert…", onClick: () => (setMenu(false), setConverting(true)) }] : []),
    ...(item.type === "deliverable" && ["in_progress", "in_review"].includes(item.status) && !external ? [{ label: "Submit for review…", onClick: () => (setMenu(false), setSubmitting(true)) }] : []),
    ...(external
      ? []
      : archived
        ? [{ label: "Restore", onClick: () => post(`/work-items/${id}/restore`) }]
        : [{ label: "Archive", onClick: () => setArchiveConfirm(true) }]),
  ];

  return (
    <div>
      <div className="mb-2 flex items-center gap-1.5 text-muted">
        <button onClick={() => window.history.length > 1 ? router.back() : router.push("/projects")} className="flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer" title="Go back">
          <ArrowLeft className="size-3.5" />
          <span className="text-xs">Back</span>
        </button>
        <span className="opacity-40">/</span>
        <Link href={`/projects/${item.projectId}`} className="hover:text-foreground">
          {item.projectCode ?? "Project"}
        </Link>
        <span>/</span>
        <span className="font-mono text-foreground">{item.key}</span>
      </div>

      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <EditableTitle key={item.title} value={item.title} disabled={readOnly} onSave={(title) => save({ title })} />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge tone="blue">{labelize(item.type)}</Badge>
            <Badge>{item.status}</Badge>
            {item.priority && <Badge>{item.priority}</Badge>}
            {item.overdue && <Badge tone="red">Overdue</Badge>}
            {item.convertedToId && <Badge tone="green">Converted</Badge>}
            {watching && <Badge tone="gray">Watching</Badge>}
          </div>
        </div>
        <div className="relative flex flex-wrap items-center gap-2">
          {awaitingClient && (
            <>
              <Button variant="secondary" disabled={action.busy} onClick={() => decide("rejected")}>
                Request changes
              </Button>
              <Button variant="accent" disabled={action.busy} onClick={() => decide("accepted")}>
                <Check className="size-4" /> Approve
              </Button>
            </>
          )}
          {!readOnly && (
            <Button
              variant={["done", "accepted"].includes(item.status) ? "secondary" : "accent"}
              onClick={() => (["done", "accepted"].includes(item.status) ? save({ status: "todo" }) : item.clientId ? setCompleting(true) : save({ status: "done" }))}
              disabled={action.busy}
            >
              <Check className={cn("size-4", ["done", "accepted"].includes(item.status) ? "text-emerald-500" : "")} />
              <span>{["done", "accepted"].includes(item.status) ? "Completed" : "Mark complete"}</span>
            </Button>
          )}
          {item.type === "deliverable" && ["in_progress", "in_review"].includes(item.status) && !external && (
            <Button onClick={() => setSubmitting(true)}>Submit for review</Button>
          )}
          <Button variant="secondary" onClick={() => setMenu(!menu)} disabled={action.busy}>
            Actions <ChevronDown />
          </Button>
          {menu && (
            <div className="animate-dialog absolute top-11 right-0 z-20 w-48 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-pop">
              {actions.map((a) => (
                <button key={a.label} onClick={a.onClick} className="block w-full cursor-pointer rounded-lg px-3 py-2 text-left text-xs font-medium text-foreground hover:bg-surface-2 transition-colors">
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {archived && (
        <div className="mb-4 flex items-center justify-between rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-warning">
          <span>This item was archived on {formatDate(item.archivedAt)} and is read-only.</span>
          {!external && (
            <Button size="sm" variant="secondary" onClick={() => post(`/work-items/${id}/restore`)}>
              Restore
            </Button>
          )}
        </div>
      )}
      {item.status === "blocked" && item.blockedReason && (
        <div className="mb-4 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-danger">Blocked: {item.blockedReason}</div>
      )}
      {item.status === "rejected" && (
        <div className="mb-4 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-danger">
          Rejected by the client{reviews.data?.[0]?.reason ? `: ${reviews.data[0].reason}` : ""}. Move it back to In progress to rework and resubmit.
        </div>
      )}
      <div className="mb-4">
        <ErrorText error={action.error} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0 space-y-5">
          <Card className="p-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-medium">Description</h3>
              {!editingDescription && !readOnly && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setDescription(item.description ?? "");
                    setEditingDescription(true);
                  }}
                >
                  Edit
                </Button>
              )}
            </div>
            {editingDescription ? (
              <div className="space-y-2">
                <MarkdownEditor rows={8} autoFocus value={description} onChange={setDescription} maxLength={50000} />
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditingDescription(false)}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    disabled={action.busy}
                    onClick={async () => {
                      await save({ description });
                      setEditingDescription(false);
                    }}
                  >
                    Save
                  </Button>
                </div>
              </div>
            ) : item.description ? (
              <Markdown text={item.description} />
            ) : (
              <p className="text-muted">No description yet.</p>
            )}
          </Card>

          {(!readOnly || !!item.acceptanceCriteria?.length || !!item.checklist?.length) && (
            <div className="grid gap-5 md:grid-cols-2">
              <ChecklistBox title="Acceptance criteria" items={item.acceptanceCriteria ?? []} readOnly={readOnly} disabled={readOnly || action.busy} onSave={(acceptanceCriteria) => save({ acceptanceCriteria })} />
              <ChecklistBox title="Checklist" items={item.checklist ?? []} readOnly={readOnly} disabled={readOnly || action.busy} onSave={(checklist) => save({ checklist })} />
            </div>
          )}

          <Children item={item} childTypes={readOnly ? [] : childTypes} onCreated={reload} />

          {!external && <Dependencies item={item} disabled={archived} onChange={reload} />}

          {item.type === "deliverable" && <Reviews reviews={reviews.data} loading={reviews.loading} error={reviews.error} />}

          <div>
            <Tabs
              value={tab}
              onChange={setTab}
              tabs={[
                { value: "comments", label: "Comments" },
                { value: "activity", label: "Activity" },
                { value: "files", label: "Files" },
                ...(external ? [] : [{ value: "time", label: "Time" }]),
              ]}
            />
            {tab === "comments" && <CommentsTab itemId={id} people={people} />}
            {tab === "activity" && <ActivityTab itemId={id} />}
            {tab === "files" && <FilesTab item={item} />}
            {tab === "time" && <TimeTab item={item} onLogged={reload} />}
          </div>
        </div>

        <Sidebar key={item.updatedAt} item={item} people={people} clients={clients.data ?? []} external={external} disabled={readOnly || action.busy} onSave={save} onBlock={() => setBlocking(true)} onComplete={() => setCompleting(true)} />
      </div>

      <BlockedModal
        open={blocking}
        people={people}
        busy={action.busy}
        onClose={() => setBlocking(false)}
        onConfirm={async (blockedReason, blockedByUserId, blockedByEmail, blockedByName) => {
          setBlocking(false);
          await save({ status: "blocked", blockedReason, blockedByUserId, blockedByEmail, blockedByName });
        }}
      />
      <CompleteModal open={completing} busy={action.busy} onClose={() => setCompleting(false)} onConfirm={complete} />
      <ConvertModal
        open={converting}
        itemId={id}
        onClose={() => setConverting(false)}
        onDone={(res) => {
          setConverting(false);
          if (res.convertedTo === "task") router.push(`/work-items/${res.id}`);
          else reload();
        }}
      />
      <MoveModal
        open={moving}
        item={item}
        onClose={() => setMoving(false)}
        onDone={() => {
          setMoving(false);
          reload();
        }}
      />
      <SubmitModal
        open={submitting}
        itemId={id}
        onClose={() => setSubmitting(false)}
        onDone={() => {
          setSubmitting(false);
          reload();
          reviews.reload();
        }}
      />
      <InputModal
        open={rejectingDeliverable}
        onClose={() => setRejectingDeliverable(false)}
        onConfirm={doReject}
        title="Request changes"
        label="What needs to change?"
        placeholder="Describe the changes required…"
        confirmLabel="Submit feedback"
      />
      <ConfirmModal
        open={archiveConfirm}
        onClose={() => setArchiveConfirm(false)}
        onConfirm={() => post(`/work-items/${id}/archive`)}
        title="Archive work item"
        message="Archive this item and all its sub-items? They will be hidden but not deleted."
        confirmLabel="Archive"
        danger
      />
    </div>
  );
}

function EditableTitle({ value, onSave, disabled }: { value: string; onSave: (v: string) => void; disabled?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  if (!editing) {
    return (
      <h1
        className={cn("text-xl font-semibold tracking-tight", !disabled && "cursor-text rounded hover:bg-surface-2")}
        onClick={() => !disabled && setEditing(true)}
        title={disabled ? undefined : "Click to edit"}
      >
        {value}
      </h1>
    );
  }
  const commit = () => {
    setEditing(false);
    if (draft.trim() && draft.trim() !== value) onSave(draft.trim());
    else setDraft(value);
  };
  return (
    <Input
      autoFocus
      value={draft}
      maxLength={200}
      className="text-lg font-semibold"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") {
          setDraft(value);
          setEditing(false);
        }
      }}
    />
  );
}

function Sidebar({ item, people, clients, external, disabled, onSave, onBlock, onComplete }: { item: Detail; people: Person[]; clients: { _id: string; name: string }[]; external: boolean; disabled: boolean; onSave: (patch: Record<string, unknown>) => void; onBlock: () => void; onComplete: () => void }) {
  const milestones = useApi<{ _id: string; name: string; status: string }[]>(!external ? `/projects/${item.projectId}/milestones` : null);
  const milestoneOptions = (milestones.data ?? []).filter((m) => m.status !== "cancelled").map((m) => ({ value: m._id, label: m.name }));
  const assignee = idOf(item.assigneeId);
  const statuses = WORK_ITEM_STATUSES.includes(item.status) ? WORK_ITEM_STATUSES : [...WORK_ITEM_STATUSES, item.status];
  const assigneeOptions = people.map((p) => ({ value: p._id, label: p.name }));
  if (assignee && !people.some((p) => p._id === assignee)) {
    const name = item.assigneeId && typeof item.assigneeId === "object" ? item.assigneeId.name : undefined;
    assigneeOptions.unshift({ value: assignee, label: name ?? "Current assignee" });
  }
  const number = (field: "estimateHours" | "storyPoints") => (e: React.FocusEvent<HTMLInputElement>) => {
    const v = e.target.value;
    if (v !== "" && Number(v) !== item[field]) onSave({ [field]: Number(v) });
  };
  const custom = item.customFields ?? {};
  const setCustom = (key: string, value: unknown) => {
    if ((value ?? "") === (custom[key] ?? "")) return;
    const next = { ...custom };
    if (value === "" || value === null || value === undefined) delete next[key];
    else next[key] = value;
    onSave({ customFields: next });
  };

  return (
    <Card className="h-fit space-y-4 p-4">
      <Field label="Status">
        <Select value={item.status} disabled={disabled} options={statuses} onChange={(e) => (e.target.value === "blocked" ? onBlock() : e.target.value === "done" && item.clientId ? onComplete() : onSave({ status: e.target.value }))} />
      </Field>
      <Field label="Priority">
        <Select value={item.priority ?? ""} disabled={disabled} options={PRIORITIES} placeholder="—" onChange={(e) => e.target.value && onSave({ priority: e.target.value })} />
      </Field>
      <Field label="Assignee">
        <Select value={assignee} disabled={disabled || external} options={assigneeOptions} placeholder="Unassigned" onChange={(e) => onSave({ assigneeId: e.target.value || null })} />
      </Field>
      {!external && milestoneOptions.length > 0 && (
        <Field label="Milestone">
          <Select
            value={idOf(item.milestoneId) ?? ""}
            disabled={disabled}
            options={milestoneOptions}
            placeholder="None"
            onChange={(e) => onSave({ milestoneId: e.target.value || null })}
          />
        </Field>
      )}
      {!external && (
        <Field label="Client" hint="The client is notified when this item is completed">
          <Select
            value={idOf(item.clientId)}
            disabled={disabled}
            options={clients.map((client) => ({ value: client._id, label: client.name }))}
            placeholder="No client"
            onChange={(e) => onSave({ clientId: e.target.value || null })}
          />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start date">
          <Input type="date" disabled={disabled} defaultValue={toDateInput(item.startDate)} onBlur={(e) => e.target.value !== toDateInput(item.startDate) && onSave({ startDate: e.target.value || null })} />
        </Field>
        <Field label="Due date">
          <Input type="date" disabled={disabled} defaultValue={toDateInput(item.dueDate)} onBlur={(e) => e.target.value !== toDateInput(item.dueDate) && onSave({ dueDate: e.target.value || null })} />
        </Field>
      </div>
      {!external && item.type !== "deliverable" && item.type !== "client_request" && (
        <div className={item.recurrence ? "grid grid-cols-2 gap-3" : ""}>
          <Field label="Repeat" hint={item.recurrence ? "Next one is created when this is done" : undefined}>
            <Select
              value={item.recurrence?.frequency ?? ""}
              disabled={disabled}
              placeholder="Does not repeat"
              options={[
                { value: "daily", label: "Daily" },
                { value: "weekly", label: "Weekly" },
                { value: "monthly", label: "Monthly" },
              ]}
              onChange={(e) => onSave({ recurrence: e.target.value ? { frequency: e.target.value, interval: item.recurrence?.interval ?? 1 } : null })}
            />
          </Field>
          {item.recurrence && (
            <Field label="Every">
              <Select
                value={String(item.recurrence.interval ?? 1)}
                disabled={disabled}
                options={[1, 2, 3, 4, 6].map((n) => ({ value: String(n), label: `${n} ${item.recurrence!.frequency === "daily" ? "day" : item.recurrence!.frequency === "weekly" ? "week" : "month"}${n === 1 ? "" : "s"}` }))}
                onChange={(e) => onSave({ recurrence: { ...item.recurrence, interval: Number(e.target.value) } })}
              />
            </Field>
          )}
        </div>
      )}
      {!external && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Estimate (h)">
            <Input type="number" min={0} step={0.5} disabled={disabled} defaultValue={item.estimateHours ?? ""} onBlur={number("estimateHours")} />
          </Field>
          <Field label="Story points">
            <Input type="number" min={0} disabled={disabled} defaultValue={item.storyPoints ?? ""} onBlur={number("storyPoints")} />
          </Field>
        </div>
      )}
      {item.type === "bug" && (
        <Field label="Severity">
          <Select value={item.severity ?? ""} disabled={disabled} options={SEVERITIES} placeholder="—" onChange={(e) => e.target.value && onSave({ severity: e.target.value })} />
        </Field>
      )}
      {!external && (
        <Field label="Labels" hint="Comma separated">
          <Input
            disabled={disabled}
            defaultValue={(item.labels ?? []).join(", ")}
            onBlur={(e) => {
              const labels = e.target.value.split(",").map((l) => l.trim()).filter(Boolean);
              if (labels.join(",") !== (item.labels ?? []).join(",")) onSave({ labels });
            }}
          />
        </Field>
      )}
      {!external &&
        (item.customFieldDefs ?? []).map((f) => {
          const value = custom[f.key];
          const label = f.required ? `${f.label} *` : f.label;
          if (f.type === "checkbox") {
            return (
              <label key={f.key} className="flex items-center gap-2">
                <input type="checkbox" checked={value === true} disabled={disabled} onChange={(e) => setCustom(f.key, e.target.checked)} />
                {label}
              </label>
            );
          }
          return (
            <Field key={f.key} label={label}>
              {f.type === "dropdown" ? (
                <Select value={String(value ?? "")} disabled={disabled} options={(f.options ?? []).map((o) => ({ value: o, label: o }))} placeholder="—" onChange={(e) => setCustom(f.key, e.target.value)} />
              ) : f.type === "user" ? (
                <Select value={String(value ?? "")} disabled={disabled} options={people.map((p) => ({ value: p._id, label: p.name }))} placeholder="—" onChange={(e) => setCustom(f.key, e.target.value)} />
              ) : f.type === "date" ? (
                <Input type="date" disabled={disabled} defaultValue={toDateInput(value as string)} onChange={(e) => setCustom(f.key, e.target.value)} />
              ) : f.type === "number" ? (
                <Input type="number" disabled={disabled} defaultValue={value as number | undefined} onBlur={(e) => setCustom(f.key, e.target.value === "" ? "" : Number(e.target.value))} />
              ) : (
                <Input disabled={disabled} defaultValue={String(value ?? "")} maxLength={500} onBlur={(e) => setCustom(f.key, e.target.value.trim())} />
              )}
            </Field>
          );
        })}
      {!external && (
        <Field label="Visibility">
          <Select value={item.visibility ?? "internal"} disabled={disabled} options={["internal", "shared"]} onChange={(e) => onSave({ visibility: e.target.value })} />
        </Field>
      )}
      {item.billable !== undefined && item.billable !== null && !external && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={!!item.billable} disabled={disabled} onChange={(e) => onSave({ billable: e.target.checked })} />
          Billable
        </label>
      )}
      <div className="space-y-1.5 border-t pt-3 text-xs text-muted">
        {item.timeLoggedHours !== undefined && <div>Time logged: {item.timeLoggedHours}h</div>}
        {item.progress?.children !== null && item.progress?.children !== undefined && <div>Sub-items done: {item.progress.children}%</div>}
        {item.progress?.checklist !== null && item.progress?.checklist !== undefined && <div>Checklist done: {item.progress.checklist}%</div>}
        <div>Created {formatDateTime(item.createdAt)}</div>
        <div>Updated {formatDateTime(item.updatedAt)}</div>
      </div>
    </Card>
  );
}

function ChecklistBox({ title, items, onSave, disabled, readOnly }: { title: string; items: CheckItem[]; onSave: (items: CheckItem[]) => void; disabled?: boolean; readOnly?: boolean }) {
  const [text, setText] = useState("");
  const plain = items.map((i) => ({ text: i.text, done: i.done }));
  const done = plain.filter((i) => i.done).length;
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-medium">{title}</h3>
        {plain.length > 0 && (
          <span className="text-xs text-muted">
            {done}/{plain.length}
          </span>
        )}
      </div>
      <ul className="space-y-1.5">
        {plain.map((c, i) => (
          <li key={i} className="group flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={c.done} disabled={disabled} onChange={() => onSave(plain.map((p, j) => (j === i ? { ...p, done: !p.done } : p)))} />
            <span className={cn("flex-1", c.done && "text-muted line-through")}>{c.text}</span>
            {!disabled && (
              <button className="cursor-pointer text-muted opacity-0 group-hover:opacity-100 hover:text-danger" onClick={() => onSave(plain.filter((_, j) => j !== i))}>
                <X className="size-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {plain.length === 0 && <p className="text-muted">Nothing added yet.</p>}
      {!readOnly && (
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          onSave([...plain, { text: text.trim(), done: false }]);
          setText("");
        }}
      >
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add item" maxLength={500} disabled={disabled} />
        <Button variant="secondary" disabled={disabled || !text.trim()}>
          Add
        </Button>
      </form>
      )}
    </Card>
  );
}

function Children({ item, childTypes, onCreated }: { item: Detail; childTypes: string[]; onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [type, setType] = useState(childTypes[0] ?? "subtask");
  const [dueDate, setDueDate] = useState("");
  const action = useAction();
  const children = item.children ?? [];

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    action.run(async () => {
      await api(`/projects/${item.projectId}/work-items`, { body: { title, type, parentId: item._id, dueDate: dueDate || undefined } });
      setOpen(false);
      setTitle("");
      setDueDate("");
      onCreated();
    });
  };

  if (children.length === 0 && childTypes.length === 0) return null;

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-medium">
          Sub-items {item.progress?.children !== null && item.progress?.children !== undefined && <span className="text-xs font-normal text-muted">· {item.progress.children}% done</span>}
        </h3>
        {childTypes.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setType(childTypes[0]);
              setOpen(true);
            }}
          >
            + Add sub-item
          </Button>
        )}
      </div>
      {children.length === 0 ? (
        <p className="text-muted">No sub-items.</p>
      ) : (
        <ul className="divide-y">
          {children.map((c) => (
            <li key={c._id ?? c.key} className="flex items-center gap-3 py-2">
              <Link href={`/work-items/${c._id}`} className="font-mono text-xs text-accent hover:underline">
                {c.key}
              </Link>
              <Link href={`/work-items/${c._id}`} className="min-w-0 flex-1 truncate hover:underline">
                {c.title}
              </Link>
              <Badge tone="gray">{labelize(c.type)}</Badge>
              <Badge>{c.status}</Badge>
            </li>
          ))}
        </ul>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Add sub-item">
        <form onSubmit={create} className="space-y-4">
          <Field label="Title">
            <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <Select value={type} onChange={(e) => setType(e.target.value)} options={childTypes} />
            </Field>
            <Field label="Due date">
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
          </div>
          <ErrorText error={action.error} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={action.busy}>{action.busy ? "Creating…" : "Create"}</Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}

function Dependencies({ item, disabled, onChange }: { item: Detail; disabled: boolean; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<SearchItem[]>([]);
  const [picked, setPicked] = useState<SearchItem | null>(null);
  const [type, setType] = useState("blocks");
  const [warnings, setWarnings] = useState<string[]>([]);
  const action = useAction();
  const dependencies = item.dependencies ?? [];
  const dependents = item.dependents ?? [];

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(async () => {
      try {
        const res = await api<Paged<SearchItem>>(`/projects/${item.projectId}/work-items`, { query: { search, limit: 10 } });
        setResults(res.items.filter((r) => r._id !== item._id));
      } catch {
        setResults([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [open, search, item.projectId, item._id]);

  const add = () =>
    action.run(async () => {
      if (!picked) return;
      const res = await api<{ warnings: string[] }>(`/work-items/${item._id}/dependencies`, { body: { dependsOnWorkItemId: picked._id, type } });
      setWarnings(res.warnings ?? []);
      setOpen(false);
      setPicked(null);
      setSearch("");
      onChange();
    });

  const remove = (dependencyId: string) =>
    action.run(async () => {
      await api(`/work-items/${item._id}/dependencies/${dependencyId}`, { method: "DELETE" });
      setWarnings([]);
      onChange();
    });

  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-medium">Dependencies</h3>
        {!disabled && (
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
            + Add dependency
          </Button>
        )}
      </div>
      {warnings.map((w) => (
        <div key={w} className="mb-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-1.5 text-xs text-warning">
          {w}
        </div>
      ))}
      <ErrorText error={action.error} />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted">This item depends on</div>
          {dependencies.length === 0 && <p className="text-muted">None</p>}
          <ul className="space-y-1.5">
            {dependencies.map((d) => (
              <li key={d._id} className="flex items-center gap-2">
                <Badge tone="gray">{labelize(d.type)}</Badge>
                <Link href={`/work-items/${d.dependsOnWorkItemId?._id}`} className="min-w-0 flex-1 truncate hover:underline">
                  <span className="font-mono text-xs text-accent">{d.dependsOnWorkItemId?.key}</span> {d.dependsOnWorkItemId?.title}
                </Link>
                {d.dependsOnWorkItemId && <Badge>{d.dependsOnWorkItemId.status}</Badge>}
                {!disabled && (
                  <button className="cursor-pointer text-muted hover:text-danger" disabled={action.busy} onClick={() => remove(d._id)}>
                    <X className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted">Items depending on this</div>
          {dependents.length === 0 && <p className="text-muted">None</p>}
          <ul className="space-y-1.5">
            {dependents.map((d) => (
              <li key={d._id} className="flex items-center gap-2">
                <Badge tone="gray">{labelize(d.type)}</Badge>
                <Link href={`/work-items/${d.workItemId?._id}`} className="min-w-0 flex-1 truncate hover:underline">
                  <span className="font-mono text-xs text-accent">{d.workItemId?.key}</span> {d.workItemId?.title}
                </Link>
                {d.workItemId && <Badge>{d.workItemId.status}</Badge>}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Add dependency">
        <div className="space-y-4">
          <Field label="Find a work item in this project">
            <Input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by key or title" />
          </Field>
          <div className="max-h-60 overflow-y-auto rounded-md border">
            {results.length === 0 && <Empty text="No matching items" />}
            {results.map((r) => (
              <button
                key={r._id}
                type="button"
                onClick={() => setPicked(r)}
                className={cn("flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left hover:bg-surface-2", picked?._id === r._id && "bg-accent/10")}
              >
                <span className="font-mono text-xs text-accent">{r.key}</span>
                <span className="min-w-0 flex-1 truncate">{r.title}</span>
                <Badge>{r.status}</Badge>
              </button>
            ))}
          </div>
          <Field label="Relationship">
            <Select
              value={type}
              onChange={(e) => setType(e.target.value)}
              options={[
                { value: "blocks", label: "Blocked by selected item" },
                { value: "relates_to", label: "Relates to" },
                { value: "duplicates", label: "Duplicates" },
              ]}
            />
          </Field>
          <ErrorText error={action.error} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={!picked || action.busy} onClick={add}>
              Add
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}

function Reviews({ reviews, loading, error }: { reviews: Review[] | null; loading: boolean; error: string | null }) {
  return (
    <Card className="p-4">
      <h3 className="mb-3 font-medium">Client reviews</h3>
      <ErrorText error={error} />
      {loading && !reviews ? (
        <Spinner />
      ) : !reviews?.length ? (
        <p className="text-muted">Not submitted to the client yet.</p>
      ) : (
        <ul className="divide-y">
          {reviews.map((r) => (
            <li key={r._id} className="space-y-1 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{r.decision}</Badge>
                <span className="text-muted">
                  Submitted by {r.submittedBy?.name ?? "—"} · {formatDateTime(r.createdAt)}
                </span>
              </div>
              {r.note && <p className="whitespace-pre-wrap">{r.note}</p>}
              {r.decidedAt && (
                <p className="text-muted">
                  {labelize(r.decision)} by {r.decidedBy?.name ?? "—"} · {formatDateTime(r.decidedAt)}
                  {r.reason && <span className="text-foreground"> — {r.reason}</span>}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ConvertModal({ open, itemId, onClose, onDone }: { open: boolean; itemId: string; onClose: () => void; onDone: (res: { convertedTo: string; id: string }) => void }) {
  const [to, setTo] = useState("task");
  const [dueDate, setDueDate] = useState("");
  const action = useAction();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    action.run(async () => {
      const res = await api<{ convertedTo: string; id: string }>(`/work-items/${itemId}/convert`, { body: { to, dueDate: to === "task" && dueDate ? dueDate : undefined } });
      onDone(res);
    });
  };
  return (
    <Modal open={open} onClose={onClose} title="Convert client request">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Convert to">
          <Select value={to} onChange={(e) => setTo(e.target.value)} options={[{ value: "task", label: "Task" }, { value: "change_request", label: "Change request" }]} />
        </Field>
        {to === "task" && (
          <Field label="Due date" hint="Defaults to the request's due date">
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        )}
        <ErrorText error={action.error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={action.busy}>Convert</Button>
        </div>
      </form>
    </Modal>
  );
}

function MoveModal({ open, item, onClose, onDone }: { open: boolean; item: Detail; onClose: () => void; onDone: () => void }) {
  const current = useApi<ProjectRow>(open ? `/projects/${item.projectId}` : null);
  const projects = useApi<Paged<ProjectRow>>(open && current.data ? "/projects" : null, { type: current.data?.type, limit: 500 });
  const [target, setTarget] = useState("");
  const action = useAction();
  const options = (projects.data?.items ?? []).filter((p) => p._id !== item.projectId).map((p) => ({ value: p._id, label: `${p.code} · ${p.name}` }));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    action.run(async () => {
      await api(`/work-items/${item._id}/move`, { body: { targetProjectId: target } });
      setTarget("");
      onDone();
    });
  };
  return (
    <Modal open={open} onClose={onClose} title={`Move ${item.key} to another project`}>
      <form onSubmit={submit} className="space-y-4">
        <ErrorText error={current.error ?? projects.error} />
        <Field label="Target project" hint={current.data ? `Only ${current.data.type} projects you can access are listed` : undefined}>
          <Select value={target} onChange={(e) => setTarget(e.target.value)} options={options} placeholder={projects.loading || current.loading ? "Loading…" : options.length ? "Select a project" : "No other projects available"} required />
        </Field>
        <p className="text-xs text-muted">Sub-items move too. The item gets a new key and is removed from its sprint, release and milestone.</p>
        <ErrorText error={action.error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={action.busy || !target}>Move</Button>
        </div>
      </form>
    </Modal>
  );
}

function SubmitModal({ open, itemId, onClose, onDone }: { open: boolean; itemId: string; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState("");
  const action = useAction();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    action.run(async () => {
      await api(`/deliverables/${itemId}/submit`, { body: { note: note.trim() || undefined } });
      setNote("");
      onDone();
    });
  };
  return (
    <Modal open={open} onClose={onClose} title="Submit deliverable for client review">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Note to the client">
          <Textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} maxLength={5000} />
        </Field>
        <p className="text-xs text-muted">The deliverable will be shared with the client and moved to Submitted to client.</p>
        <ErrorText error={action.error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={action.busy}>Submit</Button>
        </div>
      </form>
    </Modal>
  );
}

function CommentsTab({ itemId, people }: { itemId: string; people: Person[] }) {
  const { me } = useAuth();
  const { data, error, loading, reload } = useApi<CommentRow[]>(`/work-items/${itemId}/comments`);
  const [content, setContent] = useState("");
  const [visibility, setVisibility] = useState("internal");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [mentioned, setMentioned] = useState<Person[]>([]);
  const [picking, setPicking] = useState<string | null>(null);
  const action = useAction();
  const external = !!me?.user.isExternal;

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const mentionIds = [...new Set(mentioned.filter((p) => content.includes(`@${p.name}`)).map((p) => p._id))];
    action.run(async () => {
      await api(`/work-items/${itemId}/comments`, { body: { content: content.trim(), visibility: external ? undefined : visibility, mentionIds: mentionIds.length ? mentionIds : undefined } });
      setContent("");
      setMentioned([]);
      await reload();
    });
  };

  const run = (fn: () => Promise<unknown>) =>
    action.run(async () => {
      await fn();
      await reload();
    });

  return (
    <div className="space-y-4">
      <ErrorText error={error ?? action.error} />
      {loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <Card>
          <Empty text="No comments yet" />
        </Card>
      ) : (
        <ul className="space-y-3">
          {data.map((c) => {
            const mine = c.authorId?._id === me?.user._id;
            return (
              <li key={c._id}>
                <Card className="p-3">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span className="font-medium text-foreground">{c.authorId?.name ?? "—"}</span>
                    <span>{formatDateTime(c.createdAt)}</span>
                    {c.editedAt && <span>(edited)</span>}
                    <Badge tone={c.visibility === "shared" ? "blue" : "gray"}>{c.visibility}</Badge>
                    <div className="ml-auto flex gap-1">
                      {mine && editing !== c._id && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditing(c._id);
                            setDraft(c.content);
                          }}
                        >
                          Edit
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" className="text-danger" disabled={action.busy} onClick={() => confirm("Delete this comment?") && run(() => api(`/comments/${c._id}`, { method: "DELETE" }))}>
                        Delete
                      </Button>
                    </div>
                  </div>
                  {editing === c._id ? (
                    <div className="space-y-2">
                      <MarkdownEditor value={draft} onChange={setDraft} maxLength={10000} />
                      <div className="flex justify-end gap-2">
                        <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          disabled={action.busy || !draft.trim()}
                          onClick={() =>
                            run(async () => {
                              await api(`/comments/${c._id}`, { method: "PATCH", body: { content: draft.trim() } });
                              setEditing(null);
                            })
                          }
                        >
                          Save
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Markdown text={c.content} names={(c.mentionIds ?? []).map((m) => m.name ?? "").filter(Boolean)} />
                  )}
                  <div className="relative mt-2 flex flex-wrap items-center gap-1.5">
                    {(c.reactions ?? []).map((reaction) => {
                      const reacted = reaction.userIds.some((u) => u === me?.user._id);
                      return (
                        <button
                          key={reaction.emoji}
                          disabled={action.busy}
                          onClick={() => run(() => api(`/comments/${c._id}/reactions`, { body: { emoji: reaction.emoji } }))}
                          className={cn("cursor-pointer rounded-full border px-2 py-0.5 text-xs", reacted ? "border-accent bg-accent/10" : "hover:bg-surface-2")}
                        >
                          {reaction.emoji} {reaction.userIds.length}
                        </button>
                      );
                    })}
                    <button type="button" title="Add reaction" onClick={() => setPicking(picking === c._id ? null : c._id)} className="cursor-pointer rounded-full border px-2 py-0.5 text-xs text-muted hover:bg-surface-2">
                      <SmilePlus className="size-3.5" />
                    </button>
                    {picking === c._id && (
                      <div className="flex gap-0.5 rounded-full border bg-surface px-1 shadow-sm">
                        {EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            disabled={action.busy}
                            onClick={() => {
                              setPicking(null);
                              run(() => api(`/comments/${c._id}/reactions`, { body: { emoji } }));
                            }}
                            className="cursor-pointer rounded-full px-1 py-0.5 hover:bg-surface-2"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={add} className="space-y-2">
        <MarkdownEditor placeholder="Write a comment… Use @ to mention someone" value={content} onChange={setContent} maxLength={10000} people={people} onMention={(p) => setMentioned((list) => [...list, p])} />
        <div className="flex items-center justify-end gap-2">
          {!external && (
            <Select
              className="w-auto"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value)}
              options={[
                { value: "internal", label: "Internal only" },
                { value: "shared", label: "Shared with client" },
              ]}
            />
          )}
          <Button disabled={action.busy || !content.trim()}>Comment</Button>
        </div>
      </form>
    </div>
  );
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.map((v) => (v && typeof v === "object" && "text" in v ? String((v as CheckItem).text) : formatValue(v))).join(", ") || "—";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) return formatDate(value);
  if (typeof value === "object") return JSON.stringify(value);
  if (typeof value === "string") return value.length > 80 ? `${value.slice(0, 80)}…` : labelize(value);
  return String(value);
}

function ActivityTab({ itemId }: { itemId: string }) {
  const { data, error, loading } = useApi<Activity[]>(`/work-items/${itemId}/activity`);
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorText error={error} />;
  if (!data?.length) return <Card><Empty text="No activity yet" /></Card>;
  return (
    <Card className="divide-y">
      {[...data].reverse().map((a, i) => (
        <div key={i} className="px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="font-medium text-foreground">{a.actor?.name ?? "System"}</span>
            <span>{a.kind === "comment" ? "commented" : labelize(a.action ?? "updated").toLowerCase()}</span>
            <span>· {formatDateTime(a.at)}</span>
          </div>
          {a.kind === "comment" ? (
            <p className="mt-1 line-clamp-3 whitespace-pre-wrap">{a.content}</p>
          ) : (
            a.action !== "created" &&
            !!a.changes?.length && (
              <ul className="mt-1 space-y-0.5">
                {a.changes.map((c, j) => (
                  <li key={j}>
                    <span className="text-muted">{labelize(c.field)}:</span> {formatValue(c.oldValue)} → {formatValue(c.newValue)}
                  </li>
                ))}
              </ul>
            )
          )}
        </div>
      ))}
    </Card>
  );
}

function FilesTab({ item }: { item: Detail }) {
  const { me } = useAuth();
  const { data, error, loading, reload } = useApi<Attachment[]>("/attachments", { projectId: item.projectId, workItemId: item._id });
  const [visibility, setVisibility] = useState("internal");
  const input = useRef<HTMLInputElement>(null);
  const action = useAction();

  const upload = (file: File) =>
    action.run(async () => {
      const form = new FormData();
      form.append("projectId", item.projectId);
      form.append("workItemId", item._id);
      if (!me?.user.isExternal) form.append("visibility", visibility);
      form.append("file", file);
      await api("/attachments", { body: form });
      if (input.current) input.current.value = "";
      await reload();
    });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {!me?.user.isExternal && <Select className="w-auto" value={visibility} onChange={(e) => setVisibility(e.target.value)} options={["internal", "shared"]} />}
        <input ref={input} type="file" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        <Button onClick={() => input.current?.click()} disabled={action.busy}>
          {action.busy ? "Uploading…" : "Upload file"}
        </Button>
      </div>
      <ErrorText error={error ?? action.error} />
      {loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <Card>
          <Empty text="No files attached" />
        </Card>
      ) : (
        <Card className="divide-y">
          {data.map((f) => (
            <div key={f._id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{f.fileName}</div>
                <div className="text-xs text-muted">
                  v{f.version} · {(f.size / 1024).toFixed(1)} KB · {f.uploadedBy?.name ?? "—"} · {formatDateTime(f.createdAt)}
                </div>
              </div>
              <Badge tone={f.visibility === "shared" ? "blue" : "gray"}>{f.visibility}</Badge>
              <Button size="sm" variant="secondary" onClick={() => action.run(() => download(`/attachments/${f._id}/download`, f.fileName))}>
                Download
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-danger"
                disabled={action.busy}
                onClick={() =>
                  confirm(`Delete ${f.fileName}?`) &&
                  action.run(async () => {
                    await api(`/attachments/${f._id}`, { method: "DELETE" });
                    await reload();
                  })
                }
              >
                Delete
              </Button>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

function TimeTab({ item, onLogged }: { item: Detail; onLogged: () => void }) {
  const logs = useApi<TimeLog[]>("/time-logs", { workItemId: item._id });
  const [date, setDate] = useState(today());
  const [hours, setHours] = useState("1");
  const [billable, setBillable] = useState(!!item.billable);
  const [description, setDescription] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const action = useAction();
  const mine = (logs.data ?? []).filter((l) => idOf(l.workItemId) === item._id);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    action.run(async () => {
      await api("/time-logs", { body: { workItemId: item._id, date, hours: Number(hours), billable, description: description.trim() || undefined } });
      setDescription("");
      setMessage("Time logged");
      await logs.reload();
      onLogged();
    });
  };

  const startTimer = () => {
    setMessage(null);
    action.run(async () => {
      await api("/time-logs/timer/start", { body: { workItemId: item._id } });
      setMessage("Timer started. Stop it from My work.");
    });
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <form onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Date">
              <Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} required />
            </Field>
            <Field label="Hours">
              <Input type="number" min={0.25} max={24} step={0.25} value={hours} onChange={(e) => setHours(e.target.value)} required />
            </Field>
            {item.billable !== undefined && item.billable !== null && (
              <label className="flex items-center gap-2 pt-6">
                <input type="checkbox" checked={billable} onChange={(e) => setBillable(e.target.checked)} />
                Billable
              </label>
            )}
          </div>
          <Field label="Description">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
          </Field>
          <ErrorText error={action.error} />
          {message && <div className="text-success">{message}</div>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={startTimer} disabled={action.busy}>
              <Play className="fill-current" /> Start timer
            </Button>
            <Button disabled={action.busy}>Log time</Button>
          </div>
        </form>
      </Card>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-medium">My time on this item</h3>
          {item.timeLoggedHours !== undefined && <span className="text-muted">Total by everyone: {item.timeLoggedHours}h</span>}
        </div>
        {logs.loading && !logs.data ? (
          <Spinner />
        ) : mine.length === 0 ? (
          <Card>
            <Empty text="You haven't logged time here yet" />
          </Card>
        ) : (
          <Card className="divide-y">
            {mine.map((l) => (
              <div key={l._id} className="flex items-center gap-3 px-4 py-2">
                <span className="w-28 text-muted">{formatDate(l.date)}</span>
                <span className="w-14 font-medium tabular-nums">{l.hours}h</span>
                <span className="min-w-0 flex-1 truncate">{l.description}</span>
                <Badge>{l.status}</Badge>
              </div>
            ))}
          </Card>
        )}
      </div>
    </div>
  );
}
