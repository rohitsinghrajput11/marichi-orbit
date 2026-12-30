import { createReadStream, mkdirSync } from "node:fs";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import multer from "multer";
import type { Response } from "express";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { User } from "../users/user.model.js";
import { sendPush } from "../push/push.service.js";
import { ChatConversation, ChatMessage } from "./chat.model.js";

const CHAT_UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR ?? "storage/uploads", "chat");
mkdirSync(CHAT_UPLOAD_DIR, { recursive: true });

const ALLOWED_EXTS = [".pdf",".doc",".docx",".xls",".xlsx",".csv",".ppt",".pptx",".txt",".png",".jpg",".jpeg",".gif",".webp",".svg",".zip",".mp4",".mov"];

export const chatUpload = multer({
  storage: multer.diskStorage({
    destination: CHAT_UPLOAD_DIR,
    filename: (_req, _file, cb) => cb(null, randomBytes(24).toString("hex")),
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTS.includes(ext)) return cb(new HttpError(400, `File type ${ext || "unknown"} not allowed`));
    cb(null, true);
  },
});

const TYPING_TTL_MS = 5000;

// ─── SSE registry ─────────────────────────────────────────────────────────────
interface SseClient { userId: string; res: Response }
const sseMap = new Map<string, Set<SseClient>>();

function broadcast(convId: string, senderId: string, event: string, data: object) {
  const clients = sseMap.get(convId);
  if (!clients?.size) return;
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) {
    if (c.userId !== senderId) {
      try { c.res.write(payload); } catch {}
    }
  }
}

export async function connectSse(user: AuthUser, conversationId: string, res: Response) {
  const conv = await ChatConversation.findOne({ _id: conversationId, orgId: user.orgId }).lean();
  if (!conv) throw new HttpError(404, "Conversation not found");
  assertMember(conv, user.id);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  res.write("event: connected\ndata: {}\n\n");

  const client: SseClient = { userId: user.id, res };
  if (!sseMap.has(conversationId)) sseMap.set(conversationId, new Set());
  sseMap.get(conversationId)!.add(client);

  const ping = setInterval(() => { try { res.write(": ping\n\n"); } catch {} }, 20_000);
  res.on("close", () => {
    clearInterval(ping);
    const s = sseMap.get(conversationId);
    if (s) { s.delete(client); if (!s.size) sseMap.delete(conversationId); }
  });
}

function assertMember(conv: any, userId: string) {
  const ids = (conv.memberIds ?? []).map((id: any) => id.toString());
  if (!ids.includes(userId)) throw new HttpError(403, "Not a member of this conversation");
}

function activeTypers(conv: any, excludeUserId: string): string[] {
  const now = Date.now();
  const result: string[] = [];
  const typingObj = conv.typing instanceof Map ? Object.fromEntries(conv.typing) : (conv.typing ?? {});
  for (const [uid, ts] of Object.entries(typingObj)) {
    if (uid !== excludeUserId && now - new Date(ts as any).getTime() < TYPING_TTL_MS) {
      result.push(uid);
    }
  }
  return result;
}

export async function listConversations(user: AuthUser) {
  const convs = await ChatConversation.find({ orgId: user.orgId, memberIds: user.id })
    .populate("memberIds", "name email")
    .sort({ lastMessageAt: -1 })
    .lean();

  const convIds = convs.map((c: any) => c._id);
  const lastMsgs = await ChatMessage.aggregate([
    { $match: { conversationId: { $in: convIds } } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: "$conversationId", text: { $first: "$text" }, hasAttachment: { $first: { $gt: [{ $size: "$attachments" }, 0] } } } },
  ]);
  const lastMsgMap = new Map(lastMsgs.map((m: any) => [m._id.toString(), m]));

  return convs.map((c: any) => {
    const lm = lastMsgMap.get(c._id.toString());
    return { ...c, lastMessagePreview: lm ? (lm.text || (lm.hasAttachment ? "📎 Attachment" : "")) : "" };
  });
}

export async function createDirectConversation(user: AuthUser, targetUserId: string) {
  const target = await User.findOne({ _id: targetUserId, orgId: user.orgId }).select("name email").lean();
  if (!target) throw new HttpError(404, "User not found");
  if (targetUserId === user.id) throw new HttpError(400, "Cannot create a conversation with yourself");

  const existing = await ChatConversation.findOne({
    orgId: user.orgId,
    type: "direct",
    memberIds: { $all: [user.id, targetUserId], $size: 2 },
  }).populate("memberIds", "name email").lean();
  if (existing) return existing;

  const conv = await ChatConversation.create({ orgId: user.orgId, type: "direct", memberIds: [user.id, targetUserId], createdBy: user.id });
  return ChatConversation.findById(conv._id).populate("memberIds", "name email").lean();
}

export async function createGroupConversation(user: AuthUser, name: string, memberIds: string[]) {
  if (!name?.trim()) throw new HttpError(400, "Group name is required");
  const allIds = [...new Set([user.id, ...memberIds])];
  const conv = await ChatConversation.create({ orgId: user.orgId, type: "group", name: name.trim(), memberIds: allIds, createdBy: user.id });
  return ChatConversation.findById(conv._id).populate("memberIds", "name email").lean();
}

export async function getMessages(user: AuthUser, conversationId: string, before?: string) {
  const conv = await ChatConversation.findOne({ _id: conversationId, orgId: user.orgId }).lean();
  if (!conv) throw new HttpError(404, "Conversation not found");
  assertMember(conv, user.id);

  const filter: Record<string, any> = { conversationId };
  if (before) filter.createdAt = { $lt: new Date(before) };

  const messages = await ChatMessage.find(filter)
    .populate("senderId", "name email")
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  // mark all fetched messages (not sent by me) as seen
  const unread = messages.filter((m) => {
    const sid = typeof m.senderId === "object" ? (m.senderId as any)._id.toString() : String(m.senderId);
    return sid !== user.id && !((m.seenBy ?? []) as any[]).map((s: any) => s.toString()).includes(user.id);
  }).map((m) => m._id);
  if (unread.length) {
    await ChatMessage.updateMany({ _id: { $in: unread } }, { $addToSet: { seenBy: user.id } });
  }

  return messages.reverse();
}

export async function sendMessage(user: AuthUser, conversationId: string, text: string, attachments?: { fileName: string; mimeType: string; size: number; storageKey: string }[]) {
  const conv = await ChatConversation.findOne({ _id: conversationId, orgId: user.orgId });
  if (!conv) throw new HttpError(404, "Conversation not found");
  assertMember(conv, user.id);
  if (!text?.trim() && (!attachments || attachments.length === 0)) throw new HttpError(400, "Message cannot be empty");

  conv.typing?.delete(user.id);
  const msg = await ChatMessage.create({
    conversationId,
    orgId: user.orgId,
    senderId: user.id,
    text: text?.trim() ?? "",
    attachments: attachments ?? [],
    seenBy: [user.id],
  });
  conv.lastMessageAt = new Date();
  await conv.save();
  broadcast(conversationId, user.id, "msg", { _id: String(msg!._id) });

  // push notification to other members (fire-and-forget)
  const otherIds = (conv.memberIds ?? []).filter((id) => id.toString() !== user.id).map((id) => id.toString());
  if (otherIds.length) {
    const preview = text?.trim() || (attachments?.length ? "Sent an attachment" : "");
    sendPush(otherIds, { title: user.name ?? "New message", body: preview.slice(0, 120) || undefined, url: "/chat", tag: `chat-${conversationId}` }).catch(() => {});
  }

  return ChatMessage.findById(msg._id).populate("senderId", "name email").lean();
}

export async function uploadChatFile(user: AuthUser, conversationId: string, file: Express.Multer.File) {
  const conv = await ChatConversation.findOne({ _id: conversationId, orgId: user.orgId }).lean();
  if (!conv) {
    await unlink(file.path).catch(() => {});
    throw new HttpError(404, "Conversation not found");
  }
  assertMember(conv, user.id);
  return {
    fileName: path.basename(file.originalname).replace(/[^\w.\- ]/g, "_"),
    mimeType: file.mimetype,
    size: file.size,
    storageKey: file.filename,
  };
}

export async function serveChatFile(user: AuthUser, conversationId: string, attachmentId: string, res: Response) {
  const conv = await ChatConversation.findOne({ _id: conversationId, orgId: user.orgId }).lean();
  if (!conv) throw new HttpError(404, "Conversation not found");
  assertMember(conv, user.id);

  const msg = await ChatMessage.findOne({ conversationId, "attachments._id": attachmentId }).select("+attachments.storageKey").lean();
  if (!msg) throw new HttpError(404, "File not found");

  const att = (msg.attachments as any[]).find((a: any) => a._id.toString() === attachmentId);
  if (!att) throw new HttpError(404, "File not found");

  const filePath = path.join(CHAT_UPLOAD_DIR, att.storageKey);
  res.setHeader("Content-Type", att.mimeType || "application/octet-stream");
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(att.fileName)}"`);
  createReadStream(filePath).pipe(res);
}

export async function markSeen(user: AuthUser, conversationId: string) {
  const conv = await ChatConversation.findOne({ _id: conversationId, orgId: user.orgId }).lean();
  if (!conv) throw new HttpError(404, "Conversation not found");
  assertMember(conv, user.id);
  await ChatMessage.updateMany(
    { conversationId, senderId: { $ne: user.id }, seenBy: { $ne: user.id } },
    { $addToSet: { seenBy: user.id } }
  );
  return { ok: true };
}

export async function setTyping(user: AuthUser, conversationId: string) {
  const conv = await ChatConversation.findOne({ _id: conversationId, orgId: user.orgId });
  if (!conv) throw new HttpError(404, "Conversation not found");
  assertMember(conv, user.id);
  conv.typing?.set(user.id, new Date());
  await conv.save();
  broadcast(conversationId, user.id, "typing", { userId: user.id, name: user.name ?? "Someone" });
  return { ok: true };
}

export async function poll(user: AuthUser, conversationId: string, since: string) {
  const conv = await ChatConversation.findOne({ _id: conversationId, orgId: user.orgId }).lean();
  if (!conv) throw new HttpError(404, "Conversation not found");
  assertMember(conv, user.id);

  const messages = await ChatMessage.find({ conversationId, createdAt: { $gt: new Date(since) } })
    .populate("senderId", "name email")
    .sort({ createdAt: 1 })
    .lean();

  // mark new incoming messages as seen (chat window is open)
  const incoming = messages.filter((m) => {
    const sid = typeof m.senderId === "object" ? (m.senderId as any)._id.toString() : String(m.senderId);
    return sid !== user.id;
  }).map((m) => m._id);
  if (incoming.length) {
    await ChatMessage.updateMany({ _id: { $in: incoming } }, { $addToSet: { seenBy: user.id } });
  }

  // also fetch updated seenBy on my own recent messages so ticks update
  const myRecent = await ChatMessage.find({
    conversationId,
    senderId: user.id,
    createdAt: { $gt: new Date(Date.now() - 60 * 60 * 1000) },
  }).select("_id seenBy").lean();

  const typerIds = activeTypers(conv, user.id);

  return {
    messages,
    seenUpdates: myRecent,
    typingUserIds: typerIds,
  };
}

export async function listOrgUsers(user: AuthUser) {
  return User.find({ orgId: user.orgId, status: { $ne: "deactivated" }, isExternal: { $ne: true } })
    .select("name email")
    .sort({ name: 1 })
    .lean();
}

export async function getUnreadCount(user: AuthUser) {
  const convs = await ChatConversation.find({ orgId: user.orgId, memberIds: user.id }).select("_id").lean();
  const convIds = convs.map((c) => c._id);
  const filter = { conversationId: { $in: convIds }, senderId: { $ne: user.id }, seenBy: { $ne: user.id } };
  const [count, latest] = await Promise.all([
    ChatMessage.countDocuments(filter),
    ChatMessage.findOne(filter).sort({ createdAt: -1 }).select("senderId text conversationId attachments").lean(),
  ]);
  let latestMsg: { from: string; text: string; conversationId: string } | null = null;
  if (latest) {
    const sender = await User.findById(latest.senderId).select("name").lean();
    const preview = latest.text?.trim() || (latest.attachments?.length ? "Sent an attachment" : "");
    latestMsg = { from: sender?.name ?? "Someone", text: preview, conversationId: latest.conversationId.toString() };
  }
  return { unread: count, latest: latestMsg };
}
