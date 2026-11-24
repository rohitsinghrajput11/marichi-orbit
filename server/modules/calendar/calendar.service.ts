import { createHash, randomBytes } from "node:crypto";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { AuthToken } from "../auth/auth-token.model.js";
import { Leave } from "../leave/leave.model.js";
import { Milestone } from "../milestones/milestone.model.js";
import { Project } from "../projects/project.model.js";
import { Team } from "../teams/team.model.js";
import { User } from "../users/user.model.js";
import { WorkItem } from "../work-items/work-item.model.js";

const DAY = 24 * 60 * 60 * 1000;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const appUrl = () => process.env.APP_BASE_URL ?? "http://localhost:3000";

export async function feedStatus(user: AuthUser) {
  const record = await AuthToken.findOne({ userId: user.id, purpose: "calendar_feed", expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).lean();
  return { active: !!record, createdAt: record?.createdAt };
}

export async function createFeed(user: AuthUser) {
  if (user.isExternal) throw new HttpError(403, "Calendar feeds are for team members");
  await AuthToken.deleteMany({ userId: user.id, purpose: "calendar_feed" });
  const token = randomBytes(24).toString("base64url");
  await AuthToken.create({ userId: user.id, purpose: "calendar_feed", tokenHash: hash(token), expiresAt: new Date(Date.now() + 5 * 365 * DAY) });
  await recordAudit({ user, action: "calendar.feed_created", entityType: "User", entityId: user.id });
  return { token };
}

export async function revokeFeed(user: AuthUser) {
  await AuthToken.deleteMany({ userId: user.id, purpose: "calendar_feed" });
  await recordAudit({ user, action: "calendar.feed_revoked", entityType: "User", entityId: user.id });
}

const escape = (text: string) => text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const date = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 74) {
    let cut = 74;
    while (Buffer.byteLength(rest.slice(0, cut)) > 74) cut -= 1;
    out.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

type Event = { uid: string; start: Date; end: Date; summary: string; description?: string; url?: string; updated?: Date };

function vevent(e: Event) {
  return [
    "BEGIN:VEVENT",
    `UID:${e.uid}@marichi-orbit`,
    `DTSTAMP:${stamp(e.updated ?? new Date())}`,
    `DTSTART;VALUE=DATE:${date(e.start)}`,
    `DTEND;VALUE=DATE:${date(e.end)}`,
    `SUMMARY:${escape(e.summary)}`,
    e.description ? `DESCRIPTION:${escape(e.description)}` : "",
    e.url ? `URL:${e.url}` : "",
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
  ]
    .filter(Boolean)
    .map(fold)
    .join("\r\n");
}

export async function buildFeed(token: string) {
  const record = await AuthToken.findOne({ tokenHash: hash(token.replace(/\.ics$/, "")), purpose: "calendar_feed", expiresAt: { $gt: new Date() } }).lean();
  if (!record) throw new HttpError(404, "Calendar not found");
  const user = await User.findOne({ _id: record.userId, status: "active", isExternal: false }).lean();
  if (!user) throw new HttpError(404, "Calendar not found");
  const since = new Date(Date.now() - 30 * DAY);
  const events: Event[] = [];

  const tasks = await WorkItem.find({ assigneeId: user._id, archivedAt: null, dueDate: { $gte: since }, status: { $nin: ["cancelled"] } }).select("key title dueDate status projectId updatedAt").lean();
  const projects = new Map((await Project.find({ _id: { $in: tasks.map((t) => t.projectId) } }).select("code name").lean()).map((p) => [p._id.toString(), p]));
  for (const t of tasks) {
    const p = projects.get(t.projectId.toString());
    const done = ["done", "accepted"].includes(t.status);
    events.push({ uid: `task-${t._id}`, start: t.dueDate!, end: new Date(t.dueDate!.getTime() + DAY), summary: `${done ? "✓ " : ""}${t.key} ${t.title}`, description: `Due: ${t.title}\nProject: ${p?.code ?? ""} ${p?.name ?? ""}\nStatus: ${t.status}`, url: `${appUrl()}/work-items/${t._id}`, updated: t.updatedAt });
  }

  const managed = await Project.find({ orgId: user.orgId, status: { $in: ["planned", "active", "on_hold"] }, $or: [{ projectManagerId: user._id }, { ownerId: user._id }] }).select("code name").lean();
  const milestones = await Milestone.find({ projectId: { $in: managed.map((p) => p._id) }, dueDate: { $gte: since }, status: { $ne: "cancelled" } }).lean();
  for (const m of milestones) {
    const p = managed.find((x) => x._id.toString() === m.projectId.toString());
    events.push({ uid: `milestone-${m._id}`, start: m.dueDate!, end: new Date(m.dueDate!.getTime() + DAY), summary: `◆ ${p?.code} ${m.name}`, description: `Milestone ${m.status}`, url: `${appUrl()}/projects/${m.projectId}`, updated: m.updatedAt });
  }

  const led = await Team.find({ orgId: user.orgId, leadId: user._id }).select("memberIds").lean();
  const people = [user._id, ...led.flatMap((t) => t.memberIds)];
  const leaves = await Leave.find({ userId: { $in: people }, status: "approved", to: { $gte: since } }).populate("userId", "name").lean();
  for (const l of leaves as any[]) {
    const own = l.userId._id.toString() === user._id.toString();
    events.push({ uid: `leave-${l._id}`, start: l.from, end: new Date(l.to.getTime() + DAY), summary: `${own ? "Your leave" : `${l.userId.name} on leave`}${l.halfDay ? " (half day)" : ""}`, updated: l.updatedAt });
  }

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Marichi Orbit//Tasks//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    fold(`X-WR-CALNAME:${escape(`Orbit · ${user.name}`)}`),
    "X-PUBLISHED-TTL:PT1H",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    ...events.map(vevent),
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
