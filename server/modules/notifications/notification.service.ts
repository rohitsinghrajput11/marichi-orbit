import { Notification } from "./notification.model.js";
import { User } from "../users/user.model.js";
import { replyAddress } from "../inbound-email/inbound-email.service.js";
import { sendPush } from "../push/push.service.js";
import { postToChat } from "./chat.js";
import { deliverEmail } from "./mailer.js";

const APP_URL = process.env.APP_BASE_URL ?? "http://localhost:3000";

function linkFor(entityType?: string, entityId?: any, projectId?: any) {
  if (entityType === "WorkItem" && entityId) return `${APP_URL}/work-items/${entityId}`;
  if (projectId) return `${APP_URL}/projects/${projectId}`;
  return `${APP_URL}/notifications`;
}

export async function notify(data: {
  userIds: any[];
  orgId: any;
  type: string;
  title: string;
  message?: string;
  entityType?: string;
  entityId?: any;
  projectId?: any;
  skipUserId?: string;
  email?: boolean;
}) {
  await postToChat(data.orgId, data.type, data.title, linkFor(data.entityType, data.entityId, data.projectId)).catch((err) => console.error("Chat notification failed", err));
  const ids = [...new Set(data.userIds.filter(Boolean).map((u) => u.toString()))].filter((u) => u !== data.skipUserId);
  if (ids.length === 0) return;

  const users = await User.find({ _id: { $in: ids }, status: "active" }).select("email emailNotifications isExternal").lean();
  const created = await Notification.insertMany(
    users.map((u) => ({
      userId: u._id,
      orgId: data.orgId,
      type: data.type,
      title: data.title,
      message: data.message,
      entityType: data.entityType,
      entityId: data.entityId,
      projectId: data.projectId,
    }))
  );

  const link = linkFor(data.entityType, data.entityId, data.projectId);
  const body = [data.message, link].filter(Boolean).join("\n\n");
  await sendPush(users.map((u) => u._id.toString()), { title: data.title, body: data.message?.slice(0, 200), url: link, tag: data.entityId?.toString() }).catch((err) => console.error("Push failed", err));
  await Promise.all(
    users.map(async (u, i) => {
      // Mails are compulsory for external client users; they cannot be skipped
      if (data.email === false) return;
      if (!u.isExternal && u.emailNotifications === false) return;
      const replyTo = data.entityType === "WorkItem" && data.entityId ? await replyAddress(u._id, data.entityId) : null;
      const emailStatus = await deliverEmail(u.email, data.title, replyTo ? `${body}\n\nReply to this email to add a comment.` : body, undefined, replyTo ? { replyTo } : {});
      await Notification.updateOne({ _id: created[i]!._id }, { emailStatus });
    })
  );
}

export async function sendEmail(to: string, subject: string, body: string) {
  return deliverEmail(to, subject, body);
}

export async function listNotifications(userId: string, query: any) {
  const filter: Record<string, any> = { userId };
  if (query.unread) filter.isRead = false;
  const [items, total, unread] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId, isRead: false }),
  ]);
  return { items, total, unread, page: query.page, limit: query.limit };
}

export async function markRead(userId: string, notificationId: string) {
  return Notification.findOneAndUpdate({ _id: notificationId, userId }, { isRead: true }, { returnDocument: "after" });
}

export async function markAllRead(userId: string) {
  await Notification.updateMany({ userId, isRead: false }, { isRead: true });
}
