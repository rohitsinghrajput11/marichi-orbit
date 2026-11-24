import webpush from "web-push";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { PushSubscription } from "./push-subscription.model.js";

let configured: boolean | null = null;

export function pushEnabled() {
  if (configured !== null) return configured;
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return (configured = false);
  webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:no-reply@marichi-orbit.local", publicKey, privateKey);
  return (configured = true);
}

export function pushConfig() {
  return { enabled: pushEnabled(), publicKey: pushEnabled() ? process.env.VAPID_PUBLIC_KEY : null };
}

export async function subscribe(user: AuthUser, data: { endpoint: string; keys: { p256dh: string; auth: string } }, userAgent?: string) {
  if (!pushEnabled()) throw new HttpError(422, "Push notifications are not set up on the server");
  const url = new URL(data.endpoint);
  if (url.protocol !== "https:") throw new HttpError(400, "Invalid push endpoint");
  await PushSubscription.findOneAndUpdate({ endpoint: data.endpoint }, { userId: user.id, keys: data.keys, userAgent }, { upsert: true });
  return { subscribed: true };
}

export async function unsubscribe(user: AuthUser, endpoint: string) {
  await PushSubscription.deleteOne({ endpoint, userId: user.id });
  return { subscribed: false };
}

export async function sendPush(userIds: string[], payload: { title: string; body?: string; url?: string; tag?: string }) {
  if (!pushEnabled() || userIds.length === 0) return 0;
  const subs = await PushSubscription.find({ userId: { $in: userIds } }).lean();
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.keys!.p256dh, auth: s.keys!.auth } }, JSON.stringify(payload), { TTL: 60 * 60 * 24 });
        sent += 1;
        await PushSubscription.updateOne({ _id: s._id }, { lastUsedAt: new Date() });
      } catch (err: any) {
        if (err?.statusCode === 404 || err?.statusCode === 410) await PushSubscription.deleteOne({ _id: s._id });
        else console.error("Push failed", err?.statusCode ?? err?.message);
      }
    })
  );
  return sent;
}

export async function sendTest(user: AuthUser) {
  const sent = await sendPush([user.id], { title: "Marichi Orbit", body: "Push notifications are working on this device.", url: "/notifications", tag: "test" });
  if (sent === 0) throw new HttpError(422, "No device is subscribed for this account");
  return { sent };
}
