import { Types } from "mongoose";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { AuditEvent } from "../audit/audit-event.model.js";
import { Session } from "../auth/session.model.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { Client } from "../clients/client.model.js";
import { computeFinancials } from "../finance/finance.service.js";
import { Invoice } from "../invoices/invoice.model.js";
import { bookedHours } from "../bookings/booking.service.js";
import { Leave } from "../leave/leave.model.js";
import { notify } from "../notifications/notification.service.js";
import { Organization } from "../organizations/organization.model.js";
import { Project } from "../projects/project.model.js";
import { authorize, can, fieldAccess, loadVisibleProject, visibleProjects } from "../roles/authorization.service.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { TimeLog } from "../time-logs/time-log.model.js";
import { User } from "../users/user.model.js";
import { WorkItem } from "../work-items/work-item.model.js";

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;
const OPEN = ["done", "cancelled", "accepted"];
const round = (n: number) => Math.round(n * 10) / 10;

function monday(date: Date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY);
}

async function workloadPeople(user: AuthUser) {
  if (await can(user, "report.view.portfolio")) {
    return User.find({ orgId: user.orgId, isExternal: false, status: "active" }).select("name designation capacityHoursPerWeek").sort({ name: 1 }).lean();
  }
  const projects = await visibleProjects(user, { status: { $in: ["planned", "active", "on_hold"] } });
  const managed = [];
  for (const project of projects) if (await can(user, "time.view.team", { project })) managed.push(project._id);
  if (managed.length === 0) throw new HttpError(403, "You need to manage at least one project to see workload");
  const bindings = await RoleBinding.find({ projectId: { $in: managed }, status: "active" }).select("userId").lean();
  const ids = [...new Set([user.id, ...bindings.map((b) => b.userId.toString())])];
  return User.find({ _id: { $in: ids }, orgId: user.orgId, isExternal: false, status: "active" }).select("name designation capacityHoursPerWeek").sort({ name: 1 }).lean();
}

export async function workload(user: AuthUser, query: { weeks?: number }) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const people = await workloadPeople(user);
  const count = Math.min(12, Math.max(1, Number(query.weeks ?? 4)));
  const start = monday(new Date());
  const weeks = Array.from({ length: count }, (_, i) => new Date(start.getTime() + i * WEEK));
  const end = new Date(start.getTime() + count * WEEK);

  const items = await WorkItem.find({ assigneeId: { $in: people.map((p) => p._id) }, archivedAt: null, status: { $nin: OPEN } })
    .select("key title assigneeId estimateHours startDate dueDate projectId")
    .lean();
  const logged = await TimeLog.aggregate([{ $match: { workItemId: { $in: items.map((i) => i._id) } } }, { $group: { _id: "$workItemId", hours: { $sum: "$hours" } } }]);
  const spent = new Map(logged.map((l) => [l._id.toString(), l.hours]));
  const projects = new Map((await Project.find({ _id: { $in: [...new Set(items.map((i) => i.projectId.toString()))] } }).select("code").lean()).map((p) => [p._id.toString(), p.code]));
  const org = await Organization.findById(user.orgId).select("workingDays holidays").lean();
  const workDays = org?.workingDays?.length ? org.workingDays : [1, 2, 3, 4, 5];
  const holidays = new Set((org?.holidays ?? []).map((h: any) => new Date(h.date).toISOString().slice(0, 10)));
  const leaves = await Leave.find({ orgId: user.orgId, userId: { $in: people.map((p) => p._id) }, status: "approved", from: { $lt: end }, to: { $gte: start } }).lean();
  const bookings: any[] = await bookedHours(user.orgId, people.map((p) => p._id), start, end);
  const dayKey = (d: Date) => d.toISOString().slice(0, 10);
  const isWorkday = (d: Date) => workDays.includes(d.getUTCDay() === 0 ? 7 : d.getUTCDay()) && !holidays.has(dayKey(d));
  const availability = (personId: string, week: Date) => {
    let open = 0;
    let off = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(week.getTime() + i * DAY);
      if (!isWorkday(d)) continue;
      const leave = leaves.find((l) => l.userId.toString() === personId && l.from <= d && l.to >= d);
      const taken = leave ? (leave.halfDay ? 0.5 : 1) : 0;
      off += taken;
      open += 1 - taken;
    }
    return { open, off };
  };

  return {
    weeks: weeks.map((w) => w.toISOString().slice(0, 10)),
    people: people.map((person) => {
      const capacity = person.capacityHoursPerWeek ?? 40;
      const hours = weeks.map(() => 0);
      let unscheduled = 0;
      let unestimated = 0;
      let overdue = 0;
      const mine = items.filter((i) => i.assigneeId?.toString() === person._id.toString());
      for (const item of mine) {
        if (item.dueDate && item.dueDate < new Date()) overdue += 1;
        if (!item.estimateHours) {
          unestimated += 1;
          continue;
        }
        const remaining = Math.max(0, item.estimateHours - (spent.get(item._id.toString()) ?? 0));
        if (remaining === 0) continue;
        if (!item.dueDate) {
          unscheduled += remaining;
          continue;
        }
        const from = item.startDate && item.startDate > start ? item.startDate : start;
        const to = item.dueDate < start ? start : item.dueDate;
        if (from >= end) continue;
        const slots = weeks.map((w, i) => i).filter((i) => weeks[i]! <= to && new Date(weeks[i]!.getTime() + WEEK) > from);
        const spread = slots.length ? slots : [0];
        for (const i of spread) hours[i]! += remaining / spread.length;
      }
      return {
        userId: person._id,
        name: person.name,
        designation: person.designation,
        capacity,
        weeks: hours.map((h, i) => {
          const { open, off } = availability(person._id.toString(), weeks[i]!);
          const weekCapacity = round((capacity * open) / workDays.length);
          const weekEnd = new Date(weeks[i]!.getTime() + WEEK);
          const mine = bookings.filter((b) => b.userId.toString() === person._id.toString() && b.from < weekEnd && b.to >= weeks[i]!);
          const booked = round(mine.reduce((s, b) => s + b.hoursPerWeek * (open / workDays.length), 0));
          return {
            hours: round(h),
            capacity: weekCapacity,
            leaveDays: off,
            percent: weekCapacity > 0 ? Math.round((h / weekCapacity) * 100) : h > 0 ? 999 : 0,
            booked,
            bookedPercent: weekCapacity > 0 ? Math.round((booked / weekCapacity) * 100) : booked > 0 ? 999 : 0,
            bookings: mine.map((b) => ({ project: b.projectId?.code, hours: b.hoursPerWeek, status: b.status })),
          };
        }),
        openItems: mine.length,
        overdue,
        unestimated,
        unscheduledHours: round(unscheduled),
        items: mine
          .filter((i) => i.dueDate && i.dueDate < end)
          .sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime())
          .slice(0, 15)
          .map((i) => ({ _id: i._id, key: i.key, title: i.title, project: projects.get(i.projectId.toString()), dueDate: i.dueDate, estimateHours: i.estimateHours })),
      };
    }),
  };
}

export async function assessHealth(project: any) {
  const now = new Date();
  const base = { projectId: project._id, archivedAt: null };
  const [open, overdue, blocked, total, done] = await Promise.all([
    WorkItem.countDocuments({ ...base, status: { $nin: OPEN } }),
    WorkItem.countDocuments({ ...base, status: { $nin: OPEN }, dueDate: { $lt: now } }),
    WorkItem.countDocuments({ ...base, status: "blocked" }),
    WorkItem.countDocuments({ ...base, status: { $ne: "cancelled" } }),
    WorkItem.countDocuments({ ...base, status: { $in: ["done", "accepted"] } }),
  ]);
  const reasons: { level: 1 | 2; text: string }[] = [];
  const progress = total ? done / total : 0;

  if (open >= 3 && overdue / open >= 0.4) reasons.push({ level: 2, text: `${overdue} of ${open} open items are overdue` });
  else if (open >= 3 && overdue / open >= 0.2) reasons.push({ level: 1, text: `${overdue} of ${open} open items are overdue` });
  if (open >= 4 && blocked / open >= 0.25) reasons.push({ level: 1, text: `${blocked} items are blocked` });

  if (project.dueDate) {
    const due = new Date(project.dueDate);
    if (due < now) reasons.push({ level: 2, text: `Past the due date (${due.toISOString().slice(0, 10)}) with ${Math.round(progress * 100)}% done` });
    else if (due.getTime() - now.getTime() < 14 * DAY && progress < 0.8 && total > 0) reasons.push({ level: 1, text: `Due within 2 weeks and only ${Math.round(progress * 100)}% done` });
  }

  if (project.type === "service" && project.serviceDetails) {
    const f = await computeFinancials(project);
    const burn = Math.max(f.hours.burnPercent ?? 0, f.money.burnPercent ?? 0);
    let elapsed: number | null = null;
    if (project.startDate && project.dueDate) {
      const s = new Date(project.startDate).getTime();
      const e = new Date(project.dueDate).getTime();
      if (e > s) elapsed = Math.min(100, Math.max(0, ((now.getTime() - s) / (e - s)) * 100));
    }
    if (burn >= 100) reasons.push({ level: 2, text: `Budget used up (${burn}%)` });
    else if (elapsed !== null && burn - elapsed >= 30) reasons.push({ level: 2, text: `Budget ${burn}% used but only ${Math.round(elapsed)}% of the schedule has passed` });
    else if (elapsed !== null && burn - elapsed >= 15) reasons.push({ level: 1, text: `Budget ${burn}% used vs ${Math.round(elapsed)}% of schedule` });
  }

  const worst = Math.max(0, ...reasons.map((r) => r.level));
  const status = worst === 2 ? "off_track" : worst === 1 ? "at_risk" : "on_track";
  return { status, reasons: reasons.map((r) => r.text), progress: Math.round(progress * 100), open, overdue, blocked };
}

export async function healthCheck(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  return assessHealth(project);
}

const RANK: Record<string, number> = { on_track: 0, at_risk: 1, off_track: 2 };

export async function runHealthChecks() {
  const projects = await Project.find({ status: { $in: ["active", "on_hold"] } }).lean();
  let changed = 0;
  for (const project of projects) {
    try {
      const result = await assessHealth(project);
      const current = project.health?.status;
      const manual = !!project.health?.updatedBy && !project.health?.auto;
      const manualRecently = manual && !!project.health?.updatedAt && Date.now() - new Date(project.health.updatedAt).getTime() < 7 * DAY;
      if (current === result.status || manualRecently) continue;
      if (manual && RANK[result.status]! < RANK[current ?? "on_track"]!) continue;
      const reason = result.reasons.length ? result.reasons.join("; ") : "Automatic check: no warning signs";
      await Project.updateOne({ _id: project._id }, { health: { status: result.status, reason, auto: true, updatedAt: new Date() } });
      await recordAudit({ orgId: project.orgId, action: "project.health_auto", entityType: "Project", entityId: project._id, projectId: project._id, metadata: { from: current, to: result.status, reasons: result.reasons } });
      if (RANK[result.status]! > RANK[current ?? "on_track"]!) {
        await notify({
          userIds: [project.projectManagerId, project.ownerId],
          orgId: project.orgId,
          type: "health_alert",
          title: `${project.code} is now ${result.status === "off_track" ? "off track" : "at risk"}: ${result.reasons[0] ?? ""}`,
          message: result.reasons.join("\n"),
          entityType: "Project",
          entityId: project._id,
          projectId: project._id,
        });
      }
      changed += 1;
    } catch (err) {
      console.error(`Health check for ${project.code} failed`, err);
    }
  }
  return changed;
}

export async function profitability(user: AuthUser, query: { status?: string }) {
  await authorize(user, "report.view.financial");
  const filter: Record<string, any> = { type: "service" };
  filter.status = query.status ? query.status : { $in: ["planned", "active", "on_hold", "completed"] };
  const projects = await visibleProjects(user, filter);
  const clients = new Map((await Client.find({ orgId: user.orgId }).select("name").lean()).map((c) => [c._id.toString(), c.name]));
  const invoiced = await Invoice.aggregate([
    { $match: { projectId: { $in: projects.map((p) => p._id) }, status: { $in: ["sent", "paid", "draft"] } } },
    { $group: { _id: { projectId: "$projectId", status: "$status" }, total: { $sum: { $toDouble: "$total" } } } },
  ]);
  const rows = [];
  for (const project of projects) {
    const access = await fieldAccess(user, project);
    if (!access.margin) continue;
    const f = await computeFinancials(project);
    const inv = invoiced.filter((i) => i._id.projectId.toString() === project._id.toString());
    const sum = (statuses: string[]) => Math.round(inv.filter((i) => statuses.includes(i._id.status)).reduce((s, i) => s + i.total, 0) * 100) / 100;
    rows.push({
      projectId: project._id,
      code: project.code,
      name: project.name,
      client: clients.get(project.clientId?.toString() ?? ""),
      status: project.status,
      currency: f.currency,
      billingModel: f.billingModel,
      contractValue: f.money.contractValue,
      revenue: f.margin.revenue,
      cost: f.margin.cost,
      margin: f.margin.margin,
      marginPercent: f.margin.marginPercent,
      hours: f.hours.approved,
      budgetBurnPercent: f.hours.burnPercent,
      expenses: f.money.expenses,
      invoiced: sum(["draft", "sent", "paid"]),
      paid: sum(["paid"]),
      missingRates: f.missingRates,
    });
  }
  rows.sort((a, b) => (a.marginPercent ?? 999) - (b.marginPercent ?? 999));
  return rows;
}


export async function activity(user: AuthUser, query: { days?: number }) {
  await authorize(user, "org.audit.view");
  const days = Math.min(90, Math.max(1, Number(query.days ?? 30)));
  const since = new Date(Date.now() - days * DAY);
  const orgId = new Types.ObjectId(user.orgId);
  const AUTH = ["auth.login", "auth.login_failed"];
  const EXPORTS = ["data.exported", "data.imported", "invoice.emailed", "invoice.created"];

  const [daily, failedByUser, recentFailed, recentLogins, exportsList, people, activeSessions] = await Promise.all([
    AuditEvent.aggregate([
      { $match: { orgId, action: { $in: AUTH }, timestamp: { $gte: since } } },
      { $group: { _id: { day: { $dateToString: { format: "%Y-%m-%d", date: "$timestamp" } }, action: "$action" }, count: { $sum: 1 }, users: { $addToSet: "$entityId" } } },
    ]),
    AuditEvent.aggregate([
      { $match: { orgId, action: "auth.login_failed", timestamp: { $gte: since } } },
      { $group: { _id: "$entityId", count: { $sum: 1 }, last: { $max: "$timestamp" }, ips: { $addToSet: "$ip" } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]),
    AuditEvent.find({ orgId, action: "auth.login_failed", timestamp: { $gte: since } }).sort({ timestamp: -1 }).limit(20).lean(),
    AuditEvent.find({ orgId, action: "auth.login", timestamp: { $gte: since } }).sort({ timestamp: -1 }).limit(20).lean(),
    AuditEvent.find({ orgId, action: { $in: EXPORTS }, timestamp: { $gte: since } }).sort({ timestamp: -1 }).limit(30).lean(),
    User.find({ orgId }).select("name email status isExternal mfaEnabled lastLoginAt lockedUntil").lean(),
    Session.countDocuments({ userId: { $in: await User.find({ orgId }).distinct("_id") }, revokedAt: null, expiresAt: { $gt: new Date() } }),
  ]);

  const names = new Map(people.map((p) => [p._id.toString(), { name: p.name, email: p.email }]));
  const who = (id: any) => (id ? names.get(id.toString()) : undefined);
  const series = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(Date.now() - i * DAY).toISOString().slice(0, 10);
    const find = (action: string) => daily.find((d) => d._id.day === date && d._id.action === action);
    series.push({ date, logins: find("auth.login")?.count ?? 0, failed: find("auth.login_failed")?.count ?? 0, users: find("auth.login")?.users.length ?? 0 });
  }
  const internal = people.filter((p) => !p.isExternal && p.status === "active");
  const loginUsers = new Set(daily.filter((d) => d._id.action === "auth.login").flatMap((d) => d.users.map(String)));
  const dormantCutoff = new Date(Date.now() - 30 * DAY);

  return {
    days,
    totals: {
      logins: series.reduce((s, d) => s + d.logins, 0),
      failedLogins: series.reduce((s, d) => s + d.failed, 0),
      activeUsers: loginUsers.size,
      activeSessions,
      exports: exportsList.filter((e) => e.action === "data.exported").length,
      lockedAccounts: people.filter((p) => p.lockedUntil && p.lockedUntil > new Date()).length,
      mfaPercent: internal.length ? Math.round((internal.filter((p) => p.mfaEnabled).length / internal.length) * 100) : 0,
      pendingInvites: people.filter((p) => p.status === "invited").length,
      dormant: people.filter((p) => p.status === "active" && (!p.lastLoginAt || p.lastLoginAt < dormantCutoff)).length,
    },
    series,
    failedByUser: failedByUser.map((f) => ({ user: who(f._id), count: f.count, last: f.last, ips: f.ips.filter(Boolean).slice(0, 5) })),
    recentFailed: recentFailed.map((e) => ({ user: who(e.entityId), ip: e.ip, at: e.timestamp })),
    recentLogins: recentLogins.map((e) => ({ user: who(e.entityId), ip: e.ip, at: e.timestamp, method: e.metadata?.mfa ? "password + 2FA" : e.metadata?.otp ? "email code" : e.metadata?.sso ? "SSO" : "password" })),
    exports: exportsList.map((e) => ({ user: who(e.actorId), action: e.action, kind: e.metadata?.kind ?? e.metadata?.number, rows: e.metadata?.rows ?? e.metadata?.created, format: e.metadata?.format, at: e.timestamp })),
    lockedUsers: people.filter((p) => p.lockedUntil && p.lockedUntil > new Date()).map((p) => ({ name: p.name, email: p.email, until: p.lockedUntil })),
  };
}
