import { recordAudit } from "../audit/audit.service.js";
import { revokeAllSessions } from "../auth/auth.service.js";
import { weeklyClientReports } from "../client-updates/client-email.service.js";
import { checkBudgetAlerts } from "../finance/finance.service.js";
import { runHealthChecks } from "../insights/insight.service.js";
import { onLeave } from "../leave/leave.service.js";
import { blockedTaskEmail, overdueTasksEmail } from "../notifications/email-templates.js";
import { notify, sendEmail } from "../notifications/notification.service.js";
import { Organization } from "../organizations/organization.model.js";
import { Project } from "../projects/project.model.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { TimeLog } from "../time-logs/time-log.model.js";
import { Timer } from "../time-logs/timer.model.js";
import { User } from "../users/user.model.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { JobRun } from "./job-run.model.js";

const DAY = 24 * 60 * 60 * 1000;
const OPEN = { $nin: ["done", "cancelled", "accepted"] };

export async function dailyDigest() {
  const APP_URL = process.env.APP_BASE_URL ?? "http://localhost:3000";
  const projects = await Project.find({ status: { $in: ["planned", "active", "on_hold"] }, projectManagerId: { $ne: null } }).lean();
  const byManager = new Map<string, string[]>();

  // Per-developer overdue emails
  const byAssignee = new Map<string, { name: string; email: string; tasks: { title: string; projectName: string; dueDate: string; taskUrl: string }[] }>();
  for (const project of projects) {
    const [overdue, blocked, pendingTime] = await Promise.all([
      WorkItem.countDocuments({ projectId: project._id, archivedAt: null, status: OPEN, dueDate: { $lt: new Date() } }),
      WorkItem.countDocuments({ projectId: project._id, archivedAt: null, status: "blocked" }),
      TimeLog.countDocuments({ projectId: project._id, status: "submitted" }),
    ]);
    const alerts = project.serviceDetails?.alertsSent?.length ? ` budget alert ${Math.max(...project.serviceDetails.alertsSent)}%` : "";
    if (overdue + blocked + pendingTime === 0 && !alerts) continue;
    const key = project.projectManagerId!.toString();
    byManager.set(key, [...(byManager.get(key) ?? []), `${project.code}: ${overdue} overdue, ${blocked} blocked, ${pendingTime} time entries to approve${alerts}`]);

    if (overdue > 0) {
      const overdueItems = await WorkItem.find({ projectId: project._id, archivedAt: null, status: OPEN, dueDate: { $lt: new Date() }, assigneeId: { $ne: null } })
        .populate("assigneeId", "name email emailNotifications isExternal")
        .select("title dueDate assigneeId _id")
        .lean() as any[];
      for (const item of overdueItems) {
        if (!item.assigneeId?.email) continue;
        if (item.assigneeId.isExternal) continue;
        if (item.assigneeId.emailNotifications === false) continue;
        const uid = item.assigneeId._id.toString();
        if (!byAssignee.has(uid)) byAssignee.set(uid, { name: item.assigneeId.name, email: item.assigneeId.email, tasks: [] });
        byAssignee.get(uid)!.tasks.push({
          title: item.title,
          projectName: project.name,
          dueDate: new Date(item.dueDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
          taskUrl: `${APP_URL}/work-items/${item._id}`,
        });
      }
    }
  }

  for (const [managerId, lines] of byManager) {
    const manager = await User.findById(managerId).lean();
    if (!manager) continue;
    await notify({ userIds: [managerId], orgId: manager.orgId, type: "overdue", title: "Daily project digest", message: lines.join("\n") });
  }

  for (const [, { name, email, tasks }] of byAssignee) {
    if (tasks.length === 0) continue;
    const subject = `You have ${tasks.length} overdue task${tasks.length === 1 ? "" : "s"}`;
    await sendEmail(email, subject, overdueTasksEmail(name, tasks)).catch((err) => console.error("Overdue email failed", err));
  }

  return byManager.size;
}

export async function timesheetReminders() {
  const orgs = await Organization.find({}).select("_id").lean();
  let reminded = 0;
  for (const org of orgs) {
    const users = await User.find({ orgId: org._id, status: "active" }).select("_id").lean();
    const since = new Date(Date.now() - 7 * DAY);
    const pending = await TimeLog.distinct("userId", { orgId: org._id, status: { $in: ["draft", "rejected"] }, date: { $gte: since } });
    const pendingIds = new Set(pending.map(String));
    const targets = users.filter((u) => pendingIds.has(u._id.toString())).map((u) => u._id);
    await notify({ userIds: targets, orgId: org._id, type: "general", title: "Reminder: submit your weekly timesheet" });
    reminded += targets.length;
  }
  return reminded;
}

export async function timeReminders(now = new Date()) {
  let reminded = 0;
  const longTimers = await Timer.find({ startedAt: { $lt: new Date(now.getTime() - 10 * 60 * 60 * 1000) } }).populate("workItemId", "key title").lean();
  for (const timer of longTimers as any[]) {
    const user = await User.findById(timer.userId).select("orgId status").lean();
    if (!user || user.status !== "active") continue;
    const hours = Math.floor((now.getTime() - new Date(timer.startedAt).getTime()) / 3600000);
    await notify({ userIds: [timer.userId], orgId: user.orgId, type: "general", title: `Your timer on ${timer.workItemId?.key ?? "a task"} has been running for ${hours} hours. Stop it so the right time is logged.`, entityType: "WorkItem", entityId: timer.workItemId?._id });
    reminded += 1;
  }

  const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
  const weekday = yesterday.getUTCDay() === 0 ? 7 : yesterday.getUTCDay();
  const label = yesterday.toISOString().slice(0, 10);
  const orgs = await Organization.find({}).select("workingDays holidays").lean();
  for (const org of orgs) {
    if (!(org.workingDays ?? [1, 2, 3, 4, 5]).includes(weekday)) continue;
    if ((org.holidays ?? []).some((h: any) => h.date && new Date(h.date).toISOString().slice(0, 10) === label)) continue;
    const busy = await WorkItem.distinct("assigneeId", { orgId: org._id, status: { $in: ["in_progress", "in_review"] }, archivedAt: null });
    if (busy.length === 0) continue;
    const users = await User.find({ _id: { $in: busy }, orgId: org._id, status: "active", isExternal: false }).select("_id").lean();
    const logged = new Set((await TimeLog.distinct("userId", { orgId: org._id, date: { $gte: yesterday, $lt: new Date(yesterday.getTime() + DAY) } })).map(String));
    const away = await onLeave(org._id, yesterday);
    const targets = users.filter((u) => !logged.has(u._id.toString()) && !away.has(u._id.toString())).map((u) => u._id);
    if (targets.length === 0) continue;
    await notify({ userIds: targets, orgId: org._id, type: "general", title: `You haven't logged any time for ${label}. Add it from My tasks or Timesheets.`, email: false });
    reminded += targets.length;
  }
  return reminded;
}

export async function expiryWarnings() {
  const soon = new Date(Date.now() + 14 * DAY);
  const bindings = await RoleBinding.find({ status: "active", roleCode: { $in: ["CT", "CL", "GU"] }, expiresAt: { $gt: new Date(), $lte: soon } }).lean();
  for (const binding of bindings) {
    const project = binding.projectId ? await Project.findById(binding.projectId).lean() : null;
    if (!project?.projectManagerId) continue;
    const user = await User.findById(binding.userId).select("name").lean();
    await notify({
      userIds: [project.projectManagerId],
      orgId: binding.orgId,
      type: "general",
      title: `${user?.name}'s ${binding.roleCode} access to ${project.code} expires on ${binding.expiresAt!.toISOString().slice(0, 10)}`,
      entityType: "RoleBinding",
      entityId: binding._id,
      projectId: project._id,
    });
  }
  return bindings.length;
}

export async function expireBindings() {
  const expired = await RoleBinding.find({ status: "active", expiresAt: { $lte: new Date() } }).lean();
  for (const binding of expired) {
    await RoleBinding.updateOne({ _id: binding._id }, { status: "revoked", revokedAt: new Date(), reason: "expired" });
    await recordAudit({ orgId: binding.orgId, action: "binding.expired", entityType: "RoleBinding", entityId: binding._id, projectId: binding.projectId });
  }
  return expired.length;
}

export async function suspendDormantAccounts() {
  let suspended = 0;
  for (const [isExternal, days] of [[false, 60], [true, 30]] as const) {
    const cutoff = new Date(Date.now() - days * DAY);
    const users = await User.find({ status: "active", isExternal, lastLoginAt: { $lt: cutoff } }).lean();
    for (const user of users) {
      await User.updateOne({ _id: user._id }, { status: "suspended" });
      await revokeAllSessions(user._id);
      await recordAudit({ orgId: user.orgId, action: "user.suspended", entityType: "User", entityId: user._id, metadata: { reason: `dormant for ${days} days` } });
      suspended += 1;
    }
  }
  return suspended;
}

export async function blockerReminders() {
  const APP_URL = process.env.APP_BASE_URL ?? "http://localhost:3000";
  const projects = await Project.find({ status: { $in: ["planned", "active", "on_hold"] } }).select("_id name").lean();
  const byAssignee = new Map<string, { name: string; email: string; tasks: { title: string; projectName: string; reason?: string; taskUrl: string }[] }>();

  for (const project of projects) {
    const blocked = await WorkItem.find({ projectId: project._id, archivedAt: null, status: "blocked", assigneeId: { $ne: null } })
      .populate("assigneeId", "name email emailNotifications isExternal")
      .select("title blockedReason assigneeId _id")
      .lean() as any[];
    for (const item of blocked) {
      if (!item.assigneeId?.email || item.assigneeId.isExternal || item.assigneeId.emailNotifications === false) continue;
      const uid = item.assigneeId._id.toString();
      if (!byAssignee.has(uid)) byAssignee.set(uid, { name: item.assigneeId.name, email: item.assigneeId.email, tasks: [] });
      byAssignee.get(uid)!.tasks.push({ title: item.title, projectName: (project as any).name, reason: item.blockedReason, taskUrl: `${APP_URL}/work-items/${item._id}` });
    }
  }

  for (const [uid, { name, email, tasks }] of byAssignee) {
    if (!tasks.length) continue;
    const subject = `You have ${tasks.length} blocked task${tasks.length === 1 ? "" : "s"} — action needed`;
    await sendEmail(email, subject, blockedTaskEmail(name, tasks)).catch((err) => console.error("Blocker reminder failed", err));
    const user = await User.findById(uid).select("orgId").lean();
    if (user) await notify({ userIds: [uid], orgId: user.orgId, type: "general", title: subject, email: false });
  }
  return byAssignee.size;
}

export async function budgetChecks() {
  const projects = await Project.find({ type: "service", status: { $in: ["active", "on_hold"] } }).select("_id").lean();
  for (const project of projects) await checkBudgetAlerts(project._id);
  return projects.length;
}

async function claim(name: string, today: string) {
  try {
    const res = await JobRun.updateOne({ name, lastRun: { $ne: today } }, { $set: { lastRun: today } }, { upsert: true });
    return res.modifiedCount + res.upsertedCount > 0;
  } catch (err: any) {
    if (err?.code === 11000) return false;
    throw err;
  }
}

const DAILY_JOBS: [string, () => Promise<unknown>, ((now: Date) => boolean)?][] = [
  ["expireBindings", expireBindings],
  ["expiryWarnings", expiryWarnings],
  ["suspendDormantAccounts", suspendDormantAccounts],
  ["budgetChecks", budgetChecks],
  ["healthChecks", runHealthChecks],
  ["timeReminders", () => timeReminders()],
  ["dailyDigest", dailyDigest],
  ["blockerReminders", blockerReminders],
  ["timesheetReminders", timesheetReminders, (now) => now.getUTCDay() === 5],
  ["weeklyClientReports", weeklyClientReports, (now) => now.getUTCDay() === 1],
];

export function startJobs() {
  const run = async () => {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    if (now.getUTCHours() < 3) return;
    for (const [name, job, when] of DAILY_JOBS) {
      if (when && !when(now)) continue;
      try {
        if (await claim(name, today)) await job();
      } catch (err) {
        console.error(`Scheduled job ${name} failed`, err);
      }
    }
  };
  setInterval(run, 60 * 60 * 1000).unref();
  run();
}
