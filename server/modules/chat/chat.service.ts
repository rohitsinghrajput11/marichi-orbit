import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { User } from "../users/user.model.js";
import { ChatConversation, ChatMessage } from "./chat.model.js";

const TYPING_TTL_MS = 5000;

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
  return ChatConversation.find({ orgId: user.orgId, memberIds: user.id })
    .populate("memberIds", "name email")
    .sort({ lastMessageAt: -1 })
    .lean();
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
    const sid = typeof m.senderId === "object" ? (m.senderId as any)._id.toString() : m.senderId.toString();
    return sid !== user.id && !((m.seenBy ?? []) as any[]).map((s: any) => s.toString()).includes(user.id);
  }).map((m) => m._id);
  if (unread.length) {
    await ChatMessage.updateMany({ _id: { $in: unread } }, { $addToSet: { seenBy: user.id } });
  }

  return messages.reverse();
}

export async function sendMessage(user: AuthUser, conversationId: string, text: string) {
  const conv = await ChatConversation.findOne({ _id: conversationId, orgId: user.orgId });
  if (!conv) throw new HttpError(404, "Conversation not found");
  assertMember(conv, user.id);
  if (!text?.trim()) throw new HttpError(400, "Message cannot be empty");

  // mark sender as not typing
  conv.typing?.delete(user.id);
  const msg = await ChatMessage.create({
    conversationId,
    orgId: user.orgId,
    senderId: user.id,
    text: text.trim(),
    seenBy: [user.id],
  });
  conv.lastMessageAt = new Date();
  await conv.save();
  return ChatMessage.findById(msg._id).populate("senderId", "name email").lean();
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
    const sid = typeof m.senderId === "object" ? (m.senderId as any)._id.toString() : m.senderId.toString();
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
  const memberMap = new Map((conv.memberIds as any[]).map((m: any) => [m.toString(), m.toString()]));

  // resolve typer names from conv members
  const typerNames: string[] = [];
  for (const id of typerIds) typerNames.push(id);

  return {
    messages,
    seenUpdates: myRecent,
    typingUserIds: typerIds,
    // populated names come from conv — client resolves from memberIds it already has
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
  const count = await ChatMessage.countDocuments({
    conversationId: { $in: convIds },
    senderId: { $ne: user.id },
    seenBy: { $ne: user.id },
  });
  return { unread: count };
}
