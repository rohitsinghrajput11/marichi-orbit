"use client";

import { Check, CheckCheck, FileText, Hash, Image, MessageSquare, Paperclip, Plus, Search, Send, Users, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, ErrorText, Field, Input, Modal, Spinner, cn } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";

// ─── Types ───────────────────────────────────────────────────────────────────
type OrgUser  = { _id: string; name: string; email: string };
type Member   = { _id: string; name: string; email?: string };
type Conversation = {
  _id: string; type: "direct" | "group"; name?: string;
  memberIds: Member[]; lastMessageAt: string; lastMessagePreview?: string;
};
type ChatAttachment = { _id: string; fileName: string; mimeType: string; size: number };
type Message = {
  _id: string; text: string; createdAt: string;
  senderId: { _id: string; name: string } | string;
  seenBy: string[];
  attachments?: ChatAttachment[];
};
type PollResult = {
  messages: Message[];
  seenUpdates: { _id: string; seenBy: string[] }[];
  typingUserIds: string[];
};

// ─── Helpers ─────────────────────────────────────────────────────────────────
function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join("");
}

function convName(conv: Conversation, myId: string) {
  if (conv.type === "group") return conv.name ?? "Group";
  return conv.memberIds.find(m => m._id !== myId)?.name ?? "Unknown";
}

function convSubtitle(conv: Conversation, myId: string) {
  if (conv.type === "group") {
    const names = conv.memberIds.filter(m => m._id !== myId).map(m => m.name.split(" ")[0]);
    return names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3}` : "");
  }
  return conv.memberIds.find(m => m._id !== myId)?.email ?? "";
}

function getSenderId(msg: Message): string {
  return typeof msg.senderId === "object" ? msg.senderId._id : msg.senderId;
}
function getSenderName(msg: Message): string {
  return typeof msg.senderId === "object" ? msg.senderId.name : "Unknown";
}

type PendingFile = { file: File; storageKey?: string; uploading: boolean; error?: string };

function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function isImage(mimeType: string) {
  return mimeType.startsWith("image/");
}

// ─── Avatar ──────────────────────────────────────────────────────────────────
const COLORS = ["from-rose-500 to-orange-400","from-blue-500 to-cyan-400","from-violet-500 to-purple-400","from-emerald-500 to-teal-400","from-amber-500 to-yellow-400"];
function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  const color = COLORS[name.charCodeAt(0) % COLORS.length];
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-gradient-to-tr font-semibold text-white select-none", color, size === "sm" ? "size-7 text-[10px]" : "size-9 text-xs")}>
      {initials(name) || "?"}
    </span>
  );
}

// ─── Tick marks (WhatsApp style) ─────────────────────────────────────────────
function Ticks({ msg, conv, myId }: { msg: Message; conv: Conversation; myId: string }) {
  const seenBy = msg.seenBy ?? [];
  const others = conv.memberIds.filter(m => m._id !== myId);
  const allSeen = others.length > 0 && others.every(m => seenBy.includes(m._id));
  const anySeen = others.some(m => seenBy.includes(m._id));

  if (allSeen) {
    return <CheckCheck className="size-3.5 text-blue-400 shrink-0" />;
  }
  if (anySeen) {
    return <CheckCheck className="size-3.5 text-white/50 shrink-0" />;
  }
  return <Check className="size-3.5 text-white/50 shrink-0" />;
}

// ─── Message bubble ───────────────────────────────────────────────────────────
function MessageBubble({ msg, conv, myId, showName }: { msg: Message; conv: Conversation; myId: string; showName: boolean }) {
  const isMe = getSenderId(msg) === myId;
  const name = getSenderName(msg);
  const time = new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <div className={cn("flex gap-2 group px-2", isMe ? "flex-row-reverse" : "flex-row")}>
      {!isMe && <Avatar name={name} size="sm" />}
      {isMe && <div className="size-7 shrink-0" />}
      <div className={cn("max-w-[70%] space-y-0.5", isMe ? "items-end flex flex-col" : "items-start flex flex-col")}>
        {!isMe && conv.type === "group" && showName && (
          <span className="text-[11px] font-semibold text-muted px-1">{name}</span>
        )}
        <div className={cn(
          "relative rounded-2xl text-[13.5px] leading-relaxed shadow-xs overflow-hidden",
          isMe ? "bg-[#f06a6a] text-white rounded-tr-sm" : "bg-surface-2 text-foreground rounded-tl-sm border border-border"
        )}>
          {/* Attachments */}
          {(msg.attachments ?? []).map((att) => (
            <a
              key={att._id}
              href={`/api/v1/chat/${conv._id}/files/${att._id}`}
              target="_blank"
              rel="noreferrer"
              className={cn("block border-b transition-opacity hover:opacity-90", isMe ? "border-white/20" : "border-border")}
            >
              {isImage(att.mimeType) ? (
                <img
                  src={`/api/v1/chat/${conv._id}/files/${att._id}`}
                  alt={att.fileName}
                  className="max-w-[260px] max-h-[200px] object-cover rounded-t-2xl"
                  loading="lazy"
                />
              ) : (
                <div className="flex items-center gap-2 px-3 py-2">
                  <FileText className="size-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[12px] font-medium truncate max-w-[200px]">{att.fileName}</div>
                    <div className={cn("text-[10px]", isMe ? "text-white/60" : "text-muted")}>{formatBytes(att.size)}</div>
                  </div>
                </div>
              )}
            </a>
          ))}
          {/* Text */}
          {msg.text && <div className="px-3.5 py-2">{msg.text}</div>}
          {!msg.text && (msg.attachments ?? []).length === 0 && <div className="px-3.5 py-2 opacity-40 italic text-xs">Empty message</div>}
          <div className={cn("flex items-center gap-0.5 pb-1.5 pr-2 justify-end", isMe ? "opacity-100" : "hidden")}>
            <span className="text-[10px] text-white/60">{time}</span>
            <Ticks msg={msg} conv={conv} myId={myId} />
          </div>
        </div>
        {!isMe && (
          <span className="text-[10px] text-muted px-1 opacity-0 group-hover:opacity-100 transition-opacity">{time}</span>
        )}
      </div>
    </div>
  );
}

// ─── Typing indicator ─────────────────────────────────────────────────────────
function TypingBubble({ names }: { names: string[] }) {
  if (!names.length) return null;
  const label = names.length === 1 ? `${names[0]} is typing…` : `${names.slice(0, 2).join(", ")} are typing…`;
  return (
    <div className="flex gap-2 px-2 items-end">
      <Avatar name={names[0]!} size="sm" />
      <div className="bg-surface-2 border border-border rounded-2xl rounded-tl-sm px-3.5 py-2.5 flex items-center gap-1.5">
        <span className="animate-bounce size-1.5 rounded-full bg-muted [animation-delay:0ms]" />
        <span className="animate-bounce size-1.5 rounded-full bg-muted [animation-delay:150ms]" />
        <span className="animate-bounce size-1.5 rounded-full bg-muted [animation-delay:300ms]" />
        <span className="ml-1.5 text-[11px] text-muted">{label}</span>
      </div>
    </div>
  );
}

// ─── New DM modal ─────────────────────────────────────────────────────────────
function NewDMModal({ onClose, onDone }: { onClose: () => void; onDone: (c: Conversation) => void }) {
  const { data: users, loading } = useApi<OrgUser[]>("/chat/users");
  const { busy, error, run } = useAction();
  const [q, setQ] = useState("");
  const filtered = (users ?? []).filter(u => u.name.toLowerCase().includes(q.toLowerCase()) || u.email.toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal open onClose={onClose} title="New direct message">
      <div className="space-y-3">
        <Input autoFocus placeholder="Search people…" value={q} onChange={e => setQ(e.target.value)} />
        {loading ? <Spinner /> : (
          <div className="max-h-60 overflow-y-auto space-y-1 rounded-md border p-1.5">
            {filtered.length === 0 && <div className="px-3 py-4 text-center text-xs text-muted">No people found</div>}
            {filtered.map(u => (
              <button
                key={u._id}
                disabled={busy}
                className="w-full flex items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-surface-2 transition-colors cursor-pointer"
                onClick={() => run(async () => { const c = await api<Conversation>("/chat/direct", { body: { userId: u._id } }); onDone(c); })}
              >
                <Avatar name={u.name} size="sm" />
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{u.name}</div>
                  <div className="text-xs text-muted truncate">{u.email}</div>
                </div>
              </button>
            ))}
          </div>
        )}
        <ErrorText error={error} />
      </div>
    </Modal>
  );
}

// ─── New group modal ──────────────────────────────────────────────────────────
function NewGroupModal({ onClose, onDone }: { onClose: () => void; onDone: (c: Conversation) => void }) {
  const { data: users, loading } = useApi<OrgUser[]>("/chat/users");
  const { busy, error, run } = useAction();
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const filtered = (users ?? []).filter(u => u.name.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id: string) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  return (
    <Modal open onClose={onClose} title="New group">
      <div className="space-y-3">
        <Field label="Group name">
          <Input value={name} onChange={e => setName(e.target.value)} required autoFocus placeholder="e.g. Design Team" />
        </Field>
        <Input placeholder="Search members…" value={q} onChange={e => setQ(e.target.value)} />
        <div>
          {loading ? <Spinner /> : (
            <div className="max-h-52 overflow-y-auto space-y-1 rounded-md border p-1.5">
              {filtered.map(u => (
                <label key={u._id} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-surface-2">
                  <input type="checkbox" checked={selected.includes(u._id)} onChange={() => toggle(u._id)} className="rounded" />
                  <Avatar name={u.name} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{u.name}</div>
                    <div className="text-xs text-muted truncate">{u.email}</div>
                  </div>
                </label>
              ))}
            </div>
          )}
          {selected.length > 0 && <div className="mt-1 text-xs text-muted">{selected.length} member{selected.length !== 1 ? "s" : ""} selected</div>}
        </div>
        <ErrorText error={error} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={!name.trim() || selected.length === 0 || busy} onClick={() => run(async () => { const c = await api<Conversation>("/chat/group", { body: { name, memberIds: selected } }); onDone(c); })}>
            {busy ? "Creating…" : "Create group"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

// ─── Chat window ──────────────────────────────────────────────────────────────
function ChatWindow({ conv, myId }: { conv: Conversation; myId: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [typingNames, setTypingNames] = useState<string[]>([]);
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastTimestampRef = useRef<string>(new Date(0).toISOString());
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sseConnectedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, []);

  // member name lookup — keep in a ref so the polling effect always reads the latest
  const memberNameByIdRef = useRef(new Map(conv.memberIds.map(m => [m._id, m.name])));
  memberNameByIdRef.current = new Map(conv.memberIds.map(m => [m._id, m.name]));

  // load initial messages
  useEffect(() => {
    let cancelled = false;
    setMessages([]);
    setLoading(true);
    setText("");
    setPendingFiles([]);
    lastTimestampRef.current = new Date(0).toISOString();
    api<Message[]>(`/chat/${conv._id}/messages`).then(msgs => {
      if (cancelled) return;
      setMessages(msgs);
      if (msgs.length) lastTimestampRef.current = msgs[msgs.length - 1]!.createdAt;
      setLoading(false);
      api(`/chat/${conv._id}/seen`, { method: "POST" }).catch(() => {});
    }).catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [conv._id]);

  // scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, typingNames.length]);

  // SSE — real-time typing and new message signals
  useEffect(() => {
    if (loading) return;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const typingByUser = new Map<string, string>();

    const updateTyping = () => setTypingNames(Array.from(typingByUser.values()));

    const es = new EventSource(`/api/v1/chat/${conv._id}/events`, { withCredentials: true });

    es.addEventListener("connected", () => { sseConnectedRef.current = true; });

    es.addEventListener("typing", (e: MessageEvent) => {
      const { userId, name } = JSON.parse(e.data) as { userId: string; name: string };
      typingByUser.set(userId, name);
      updateTyping();
      const existing = timers.get(userId);
      if (existing) clearTimeout(existing);
      timers.set(userId, setTimeout(() => {
        typingByUser.delete(userId);
        timers.delete(userId);
        updateTyping();
      }, 5500));
    });

    es.addEventListener("msg", () => {
      api<PollResult>(`/chat/${conv._id}/poll`, { query: { since: lastTimestampRef.current } })
        .then(result => {
          if (result.messages.length) {
            lastTimestampRef.current = result.messages[result.messages.length - 1]!.createdAt;
            setMessages(prev => {
              const ids = new Set(prev.map(m => m._id));
              return [...prev, ...result.messages.filter(m => !ids.has(m._id))];
            });
          }
          if (result.seenUpdates.length) {
            setMessages(prev => prev.map(m => {
              const upd = result.seenUpdates.find(u => u._id === m._id);
              return upd ? { ...m, seenBy: upd.seenBy } : m;
            }));
          }
        })
        .catch(() => {});
    });

    es.onerror = () => { sseConnectedRef.current = false; };

    return () => {
      es.close();
      sseConnectedRef.current = false;
      for (const t of timers.values()) clearTimeout(t);
    };
  }, [conv._id, loading]);

  // fallback poll every 10s — covers seenBy ticks and typing when SSE is down
  useEffect(() => {
    if (loading) return;
    const id = setInterval(async () => {
      try {
        const result = await api<PollResult>(`/chat/${conv._id}/poll`, { query: { since: lastTimestampRef.current } });
        if (result.messages.length > 0) {
          lastTimestampRef.current = result.messages[result.messages.length - 1]!.createdAt;
          setMessages(prev => {
            const ids = new Set(prev.map(m => m._id));
            return [...prev, ...result.messages.filter(m => !ids.has(m._id))];
          });
        }
        if (result.seenUpdates.length > 0) {
          setMessages(prev => prev.map(m => {
            const upd = result.seenUpdates.find(u => u._id === m._id);
            return upd ? { ...m, seenBy: upd.seenBy } : m;
          }));
        }
        // typing only matters as fallback when SSE is disconnected
        if (!sseConnectedRef.current) {
          const names = result.typingUserIds.map(id => memberNameByIdRef.current.get(id) ?? "Someone").filter(Boolean);
          setTypingNames(names);
        }
      } catch {}
    }, 10_000);
    return () => clearInterval(id);
  }, [conv._id, loading]);

  const sendTyping = useCallback(() => {
    api(`/chat/${conv._id}/typing`, { method: "POST" }).catch(() => {});
  }, [conv._id]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); return; }
    // throttle typing events — send at most once per 2s
    if (typingTimerRef.current) return;
    sendTyping();
    typingTimerRef.current = setTimeout(() => { typingTimerRef.current = null; }, 2000);
  };

  const pickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const entry: PendingFile = { file, uploading: true };
    setPendingFiles(prev => [...prev, entry]);
    const form = new FormData();
    form.append("file", file);
    api<{ storageKey: string; fileName: string; mimeType: string; size: number }>(`/chat/${conv._id}/upload`, { method: "POST", body: form as any })
      .then((data) => {
        setPendingFiles(prev => prev.map(p => p.file === file ? { ...p, uploading: false, storageKey: data.storageKey } : p));
      })
      .catch((err: any) => {
        setPendingFiles(prev => prev.map(p => p.file === file ? { ...p, uploading: false, error: String(err?.message ?? "Upload failed") } : p));
      });
  };

  const removePending = (file: File) => setPendingFiles(prev => prev.filter(p => p.file !== file));

  const send = async () => {
    const t = text.trim();
    const readyFiles = pendingFiles.filter(p => !p.uploading && !p.error && p.storageKey);
    if (!t && readyFiles.length === 0) return;
    if (sending || pendingFiles.some(p => p.uploading)) return;
    setSending(true);
    setText("");
    setPendingFiles([]);
    try {
      const attachments = readyFiles.map(p => ({
        fileName: p.file.name,
        mimeType: p.file.type || "application/octet-stream",
        size: p.file.size,
        storageKey: p.storageKey!,
      }));
      const msg = await api<Message>(`/chat/${conv._id}/messages`, { body: { text: t, attachments } });
      lastTimestampRef.current = msg.createdAt;
      setMessages(prev => [...prev, msg]);
      setTypingNames([]);
    } catch {
      // restore content so user doesn't lose their message
      setText(t);
      setPendingFiles(readyFiles);
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  };

  const name = convName(conv, myId);

  return (
    <div className="flex flex-1 flex-col min-h-0">
      {/* Header */}
      <div className="flex shrink-0 items-center gap-3 border-b border-border bg-surface px-4 py-3 shadow-xs">
        {conv.type === "group"
          ? <div className="flex size-10 items-center justify-center rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-400"><Hash className="size-5" /></div>
          : <Avatar name={name} />
        }
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{name}</div>
          <div className="text-xs text-muted">
            {conv.type === "group" ? `${conv.memberIds.length} members · ${convSubtitle(conv, myId)}` : convSubtitle(conv, myId)}
          </div>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto py-4 space-y-1.5 min-h-0 bg-[url('/chat-bg.svg')] bg-surface/95">
        {loading ? (
          <div className="flex h-full items-center justify-center"><Spinner /></div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-muted">
            <MessageSquare className="size-10 opacity-20" />
            <p className="text-sm">No messages yet. Say hello!</p>
          </div>
        ) : (
          messages.map((m, i) => {
            const prevSender = i > 0 ? getSenderId(messages[i - 1]!) : null;
            const showName = prevSender !== getSenderId(m);
            return <MessageBubble key={m._id} msg={m} conv={conv} myId={myId} showName={showName} />;
          })
        )}
        <TypingBubble names={typingNames} />
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="shrink-0 border-t border-border bg-surface px-4 py-3">
        {/* Pending files strip */}
        {pendingFiles.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {pendingFiles.map((p, i) => (
              <div key={i} className={cn("flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px]", p.error ? "border-red-300 bg-red-50 text-red-600 dark:bg-red-950/30" : "border-border bg-surface-2")}>
                {p.uploading
                  ? <span className="size-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  : p.error ? <X className="size-3 text-red-500" /> : <FileText className="size-3 text-muted" />}
                <span className="max-w-[120px] truncate">{p.file.name}</span>
                {!p.uploading && <button onClick={() => removePending(p.file)} className="ml-0.5 text-muted hover:text-foreground cursor-pointer"><X className="size-3" /></button>}
              </div>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2">
          <input ref={fileInputRef} type="file" className="hidden" onChange={pickFile} />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-2 text-muted hover:text-foreground hover:bg-surface transition-colors cursor-pointer"
            title="Attach file"
          >
            <Paperclip className="size-4" />
          </button>
          <textarea
            ref={textareaRef}
            className="flex-1 min-h-[40px] max-h-32 resize-none rounded-xl border border-border bg-surface-2 px-3.5 py-2.5 text-[13.5px] outline-none focus:border-[#f06a6a] focus:ring-1 focus:ring-[#f06a6a]/30 transition-all placeholder:text-muted"
            placeholder={`Message ${name}…`}
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
          />
          <button
            onClick={send}
            disabled={((!text.trim() && pendingFiles.filter(p => p.storageKey).length === 0)) || sending || pendingFiles.some(p => p.uploading)}
            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#f06a6a] text-white hover:bg-[#d95c5c] disabled:opacity-40 transition-all cursor-pointer"
          >
            <Send className="size-4" />
          </button>
        </div>
        <p className="mt-1 text-[10.5px] text-muted text-right">Enter to send · Shift+Enter for new line · 📎 to attach files</p>
      </div>
    </div>
  );
}

// ─── Sidebar conversation item ────────────────────────────────────────────────
function ConvItem({ conv, myId, active, onClick }: { conv: Conversation; myId: string; active: boolean; onClick: () => void }) {
  const name = convName(conv, myId);
  return (
    <button
      onClick={onClick}
      className={cn("w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors cursor-pointer", active ? "bg-[#f06a6a]/12 text-[#f06a6a]" : "hover:bg-surface-2 text-foreground")}
    >
      {conv.type === "group"
        ? <div className={cn("flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold", active ? "bg-[#f06a6a]/20 text-[#f06a6a]" : "bg-violet-500/15 text-violet-600 dark:text-violet-400")}><Hash className="size-4" /></div>
        : <Avatar name={name} />
      }
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold truncate">{name}</div>
        <div className="text-[11px] text-muted truncate">
          {conv.lastMessagePreview || convSubtitle(conv, myId)}
        </div>
      </div>
    </button>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function ChatPage() {
  const { me } = useAuth();
  const myId = me?.user._id ?? "";
  const { data: convs, loading, reload } = useApi<Conversation[]>("/chat");
  const [active, setActive] = useState<Conversation | null>(null);
  const [showDM, setShowDM] = useState(false);
  const [showGroup, setShowGroup] = useState(false);
  const [search, setSearch] = useState("");

  const filtered = (convs ?? []).filter(c => convName(c, myId).toLowerCase().includes(search.toLowerCase()));
  const dms = filtered.filter(c => c.type === "direct");
  const groups = filtered.filter(c => c.type === "group");

  const onNewConv = (c: Conversation) => { reload(); setActive(c); setShowDM(false); setShowGroup(false); };

  return (
    <div className="flex h-[calc(100vh-57px)] overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
      {/* ── Sidebar ─────────────────────────────────────── */}
      <div className="flex w-64 shrink-0 flex-col border-r border-border bg-surface-2/40">
        <div className="shrink-0 px-3 pt-4 pb-2">
          <h1 className="mb-3 px-1 text-base font-bold tracking-tight">Messages</h1>
          <div className="relative mb-2">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted pointer-events-none" />
            <input
              className="w-full rounded-lg border border-border bg-surface py-1.5 pl-7 pr-3 text-xs outline-none focus:border-[#f06a6a] transition-colors"
              placeholder="Search…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-4">
          {/* DMs */}
          <div>
            <div className="flex items-center justify-between px-1 mb-1">
              <span className="text-[10px] font-bold uppercase tracking-widest text-muted">Direct Messages</span>
              <button onClick={() => setShowDM(true)} title="New DM" className="text-muted hover:text-foreground cursor-pointer rounded p-0.5 hover:bg-surface-2 transition-colors">
                <Plus className="size-3.5" />
              </button>
            </div>
            {loading ? <div className="px-2 py-1"><Spinner /></div>
              : dms.length === 0 ? <div className="px-2 py-1 text-xs text-muted italic">No direct messages</div>
              : dms.map(c => <ConvItem key={c._id} conv={c} myId={myId} active={active?._id === c._id} onClick={() => setActive(c)} />)}
          </div>

          {/* Groups */}
          <div>
            <div className="flex items-center justify-between px-1 mb-1">
              <span className="text-[10px] font-bold uppercase tracking-widest text-muted">Groups</span>
              <button onClick={() => setShowGroup(true)} title="New group" className="text-muted hover:text-foreground cursor-pointer rounded p-0.5 hover:bg-surface-2 transition-colors">
                <Plus className="size-3.5" />
              </button>
            </div>
            {groups.length === 0 ? <div className="px-2 py-1 text-xs text-muted italic">No groups</div>
              : groups.map(c => <ConvItem key={c._id} conv={c} myId={myId} active={active?._id === c._id} onClick={() => setActive(c)} />)}
          </div>
        </div>

        {/* Bottom buttons */}
        <div className="shrink-0 border-t border-border p-3 space-y-1.5">
          <Button size="sm" variant="secondary" className="w-full" onClick={() => setShowDM(true)}>
            <MessageSquare className="size-3.5" /> New message
          </Button>
          <Button size="sm" variant="secondary" className="w-full" onClick={() => setShowGroup(true)}>
            <Users className="size-3.5" /> New group
          </Button>
        </div>
      </div>

      {/* ── Chat area ───────────────────────────────────── */}
      <div className="flex flex-1 flex-col min-w-0 min-h-0">
        {active
          ? <ChatWindow key={active._id} conv={active} myId={myId} />
          : (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 text-muted">
              <div className="rounded-2xl bg-surface-2/60 p-8 text-center space-y-3">
                <MessageSquare className="size-14 opacity-15 mx-auto" />
                <p className="text-sm font-semibold">Select a conversation</p>
                <p className="text-xs opacity-70">Or start a new message or group</p>
              </div>
            </div>
          )
        }
      </div>

      {showDM    && <NewDMModal    onClose={() => setShowDM(false)}    onDone={onNewConv} />}
      {showGroup && <NewGroupModal onClose={() => setShowGroup(false)} onDone={onNewConv} />}
    </div>
  );
}
