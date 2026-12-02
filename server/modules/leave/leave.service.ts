import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { notify } from "../notifications/notification.service.js";
import { Organization } from "../organizations/organization.model.js";
import { can } from "../roles/authorization.service.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { Team } from "../teams/team.model.js";
import { User } from "../users/user.model.js";
import { Leave } from "./leave.model.js";

const DAY = 24 * 60 * 60 * 1000;
const utcDay = (d: Date | string) => {
  const x = new Date(d);
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()));
};

async function approversFor(user: { orgId: any; _id?: any; id?: string }, userId: string) {
  const teams = await Team.find({ orgId: user.orgId, memberIds: userId, leadId: { $ne: null } }).select("leadId").lean();
  const leads = teams.map((t) => t.leadId!.toString()).filter((id) => id !== userId);
  if (leads.length) return [...new Set(leads)];
  const admins = await RoleBinding.find({ orgId: user.orgId, scopeType: "organization", roleCode: { $in: ["OA", "SA"] }, status: "active" }).select("userId").lean();
  return [...new Set(admins.map((a) => a.userId.toString()).filter((id) => id !== userId))];
}

async function canDecide(user: AuthUser, leave: any) {
  if (leave.userId.toString() === user.id) return false;
  if (await can(user, "user.update")) return true;
  return !!(await Team.exists({ orgId: user.orgId, leadId: user.id, memberIds: leave.userId }));
}

export async function workingDays(orgId: any, from: Date, to: Date) {
  const org = await Organization.findById(orgId).select("workingDays holidays").lean();
  const days = org?.workingDays ?? [1, 2, 3, 4, 5];
  const holidays = new Set((org?.holidays ?? []).map((h: any) => utcDay(h.date).toISOString().slice(0, 10)));
  let count = 0;
  for (let d = utcDay(from); d <= utcDay(to); d = new Date(d.getTime() + DAY)) {
    const weekday = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
    if (days.includes(weekday) && !holidays.has(d.toISOString().slice(0, 10))) count += 1;
  }
  return count;
}

function present(leave: any, days?: number) {
  return { ...leave, days };
}

export async function listLeave(user: AuthUser, query: { from?: Date; to?: Date; userId?: string; status?: string; mine?: string }) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const from = query.from ?? new Date(Date.now() - 30 * DAY);
  const to = query.to ?? new Date(Date.now() + 120 * DAY);
  const filter: Record<string, any> = { orgId: user.orgId, from: { $lte: to }, to: { $gte: from } };
  if (query.userId) filter.userId = query.userId;
  if (query.mine === "true") filter.userId = user.id;
  const manager = await can(user, "user.update");
  const ledTeams = await Team.find({ orgId: user.orgId, leadId: user.id }).select("memberIds").lean();
  const ledMembers = new Set(ledTeams.flatMap((t) => t.memberIds.map(String)));
  const leaves = await Leave.find({ ...filter, status: query.status ? query.status : { $in: ["pending", "approved"] } } as Record<string, any>)
    .populate("userId", "name email designation")
    .populate("decidedBy", "name")
    .sort({ from: 1 })
    .lean();
  const result = [];
  for (const leave of leaves as any[]) {
    const ownerId = leave.userId?._id?.toString();
    const mine = ownerId === user.id;
    const approver = manager || ledMembers.has(ownerId);
    if (leave.status !== "approved" && !mine && !approver) continue;
    const visible = mine || approver ? leave : { ...leave, note: undefined, type: leave.type === "sick" ? "other" : leave.type };
    result.push({ ...present(visible, await workingDays(user.orgId, leave.from, leave.to)), canDecide: leave.status === "pending" && !mine && approver });
  }
  return result;
}

export async function requestLeave(user: AuthUser, data: { from: Date; to: Date; type?: string; halfDay?: boolean; note?: string; userId?: string }) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const forUser = data.userId && data.userId !== user.id ? data.userId : user.id;
  const onBehalf = forUser !== user.id;
  if (onBehalf && !(await can(user, "user.update"))) throw new HttpError(403, "You can only add leave for yourself");
  const target = await User.findOne({ _id: forUser, orgId: user.orgId, isExternal: false, status: { $in: ["active", "invited"] } }).lean();
  if (!target) throw new HttpError(404, "User not found");
  const from = utcDay(data.from);
  const to = utcDay(data.to);
  if (to < from) throw new HttpError(400, "End date cannot be before start date");
  if (to.getTime() - from.getTime() > 120 * DAY) throw new HttpError(400, "Leave can be at most 120 days at a time");
  if (data.halfDay && to.getTime() !== from.getTime()) throw new HttpError(400, "A half day must start and end on the same date");
  const overlap = await Leave.exists({ userId: forUser, status: { $in: ["pending", "approved"] }, from: { $lte: to }, to: { $gte: from } });
  if (overlap) throw new HttpError(409, "This overlaps leave that is already requested");
  const days = await workingDays(user.orgId, from, to);
  if (days === 0) throw new HttpError(422, "These dates are all weekends or holidays");

  const leave = await Leave.create({
    orgId: user.orgId,
    userId: forUser,
    from,
    to,
    type: (data.type ?? "vacation") as any,
    halfDay: !!data.halfDay,
    note: data.note,
    status: onBehalf ? "approved" : "pending",
    decidedBy: onBehalf ? user.id : undefined,
    decidedAt: onBehalf ? new Date() : undefined,
    createdBy: user.id,
  });
  await recordAudit({ user, action: onBehalf ? "leave.recorded" : "leave.requested", entityType: "Leave", entityId: leave._id, metadata: { userId: forUser, days } });
  const range = `${from.toISOString().slice(0, 10)}${to.getTime() !== from.getTime() ? ` to ${to.toISOString().slice(0, 10)}` : ""}`;
  if (onBehalf) {
    await notify({ userIds: [forUser], orgId: user.orgId, type: "general", title: `${user.name} added ${data.halfDay ? "half a day" : `${days} day${days === 1 ? "" : "s"}`} of leave for you (${range})` });
  } else {
    await notify({ userIds: await approversFor({ orgId: user.orgId }, user.id), orgId: user.orgId, type: "leave_requested", entityType: "Leave", entityId: leave._id, title: `${user.name} requested ${data.halfDay ? "half a day" : `${days} day${days === 1 ? "" : "s"}`} of ${data.type ?? "vacation"} leave (${range})`, message: data.note });
  }
  return present(leave.toObject(), days);
}

export async function decideLeave(user: AuthUser, leaveId: string, decision: "approved" | "rejected", note?: string) {
  const leave = await Leave.findOne({ _id: leaveId, orgId: user.orgId });
  if (!leave) throw new HttpError(404, "Leave not found");
  if (!(await canDecide(user, leave))) throw new HttpError(403, "Only the team lead or an admin can decide this leave");
  if (leave.status !== "pending") throw new HttpError(409, `This leave is already ${leave.status}`);
  leave.status = decision;
  leave.decidedBy = user.id as any;
  leave.decidedAt = new Date();
  leave.decisionNote = note;
  await leave.save();
  await recordAudit({ user, action: `leave.${decision}`, entityType: "Leave", entityId: leave._id });
  await notify({ userIds: [leave.userId], orgId: user.orgId, type: "general", title: `Your leave from ${leave.from.toISOString().slice(0, 10)} was ${decision}${note ? `: ${note}` : ""}` });
  return leave;
}

export async function cancelLeave(user: AuthUser, leaveId: string) {
  const leave = await Leave.findOne({ _id: leaveId, orgId: user.orgId });
  if (!leave) throw new HttpError(404, "Leave not found");
  const own = leave.userId.toString() === user.id;
  if (!own && !(await can(user, "user.update"))) throw new HttpError(403, "Not allowed");
  if (!["pending", "approved"].includes(leave.status)) throw new HttpError(409, `This leave is already ${leave.status}`);
  leave.status = "cancelled";
  await leave.save();
  await recordAudit({ user, action: "leave.cancelled", entityType: "Leave", entityId: leave._id });
  return leave;
}

export async function leaveDaysByUser(orgId: any, userIds: any[], from: Date, to: Date) {
  const leaves = await Leave.find({ orgId, userId: { $in: userIds }, status: "approved", from: { $lte: to }, to: { $gte: from } }).lean();
  return leaves;
}

export async function onLeave(orgId: any, day: Date) {
  const d = utcDay(day);
  const leaves = await Leave.find({ orgId, status: "approved", halfDay: false, from: { $lte: d }, to: { $gte: d } }).select("userId").lean();
  return new Set(leaves.map((l) => l.userId.toString()));
}

export async function myLeaveStats(user: AuthUser) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const year = new Date().getUTCFullYear();
  const from = new Date(Date.UTC(year, 0, 1));
  const to = new Date(Date.UTC(year, 11, 31));
  const leaves = await Leave.find({ orgId: user.orgId, userId: user.id, status: "approved", from: { $lte: to }, to: { $gte: from } }).lean();
  let usedDays = 0;
  for (const l of leaves as any[]) {
    usedDays += l.halfDay ? 0.5 : await workingDays(user.orgId, l.from, l.to);
  }
  const { User } = await import("../users/user.model.js");
  const me = await User.findById(user.id).select("leaveEntitlementDaysPerYear").lean();
  return { usedDays, entitlement: (me as any)?.leaveEntitlementDaysPerYear };
}
