import { Notification } from "./notification.model.js";
import { User } from "../users/user.model.js";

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
}) {
  const ids = [...new Set(data.userIds.filter(Boolean).map((u) => u.toString()))].filter((u) => u !== data.skipUserId);
  if (ids.length === 0) return;

  const users = await User.find({ _id: { $in: ids }, status: "active" }).select("email").lean();
  await Notification.insertMany(
    users.map((u) => ({
      userId: u._id,
      orgId: data.orgId,
      type: data.type,
      title: data.title,
      message: data.message,
      entityType: data.entityType,
      entityId: data.entityId,
      projectId: data.projectId,
      emailStatus: "logged",
    }))
  );

  for (const u of users) {
    console.log(`[email:dev] to=${u.email} subject="${data.title}"`);
  }
}

export async function sendEmail(to: string, subject: string, body: string) {
  console.log(`[email:dev] to=${to} subject="${subject}"\n${body}`);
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
