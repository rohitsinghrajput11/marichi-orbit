import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { HttpError } from "../../middleware/error.middleware.js";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { AuthToken } from "../auth/auth-token.model.js";
import { recordAudit } from "../audit/audit.service.js";
import { createComment } from "../comments/comment.service.js";
import { User } from "../users/user.model.js";

const DAY = 24 * 60 * 60 * 1000;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export const inboundDomain = () => process.env.INBOUND_EMAIL_DOMAIN?.trim().toLowerCase() || null;

export async function replyAddress(userId: any, workItemId: any) {
  const domain = inboundDomain();
  if (!domain) return null;
  const token = randomBytes(18).toString("base64url").replace(/[-_]/g, "x");
  await AuthToken.create({ userId, purpose: "email_reply", tokenHash: hash(token), expiresAt: new Date(Date.now() + 30 * DAY), data: { workItemId: workItemId.toString() } });
  return `reply+${token}@${domain}`;
}

function address(value: string) {
  const match = value.match(/<([^>]+)>/);
  return (match ? match[1]! : value).trim().toLowerCase();
}

export function stripReply(text: string) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    if (/^On .+wrote:$/i.test(t) || /^-{2,}\s*Original Message\s*-{2,}$/i.test(t) || /^From:\s/i.test(t) || /^Sent from my /i.test(t) || /^_{5,}$/.test(t)) break;
    if (t.startsWith(">")) continue;
    if (t === "--") break;
    out.push(line);
  }
  return out.join("\n").trim();
}

function secretOk(given?: string) {
  const expected = process.env.INBOUND_EMAIL_SECRET;
  if (!expected || !given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function handleInbound(secret: string | undefined, payload: Record<string, any>) {
  if (!inboundDomain()) throw new HttpError(404, "Not found");
  if (!secretOk(secret)) throw new HttpError(401, "Invalid secret");
  const to = String(payload.OriginalRecipient ?? payload.recipient ?? payload.To ?? payload.to ?? "");
  const from = String(payload.From ?? payload.sender ?? payload.from ?? "");
  const text = String(payload.StrippedTextReply || payload["stripped-text"] || payload.text || payload.TextBody || payload["body-plain"] || "");
  const token = to.match(/reply\+([a-z0-9]+)@/i)?.[1];
  if (!token) return { accepted: false, reason: "no reply token" };

  const record = await AuthToken.findOne({ tokenHash: hash(token), purpose: "email_reply", expiresAt: { $gt: new Date() } }).lean();
  if (!record) return { accepted: false, reason: "expired or unknown token" };
  const user = await User.findOne({ _id: record.userId, status: "active" }).lean();
  if (!user || address(from) !== user.email.toLowerCase()) return { accepted: false, reason: "sender does not match" };
  const content = stripReply(text).slice(0, 10000);
  if (!content) return { accepted: false, reason: "empty reply" };

  const authUser: AuthUser = {
    id: user._id.toString(),
    orgId: user.orgId.toString(),
    name: user.name,
    email: user.email,
    isExternal: user.isExternal,
    clientId: user.clientId?.toString() ?? null,
    isClientAdmin: !!user.isClientAdmin,
    department: user.department ?? null,
    sessionId: "email-reply",
  };
  const comment = await createComment(authUser, record.data.workItemId, { content, visibility: "internal" });
  await recordAudit({ user: authUser, action: "comment.by_email", entityType: "Comment", entityId: comment._id });
  return { accepted: true, commentId: comment._id };
}
