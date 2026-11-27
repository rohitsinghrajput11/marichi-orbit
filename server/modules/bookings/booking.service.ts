import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { notify } from "../notifications/notification.service.js";
import { Project } from "../projects/project.model.js";
import { authorize, can, loadVisibleProject, visibleProjects } from "../roles/authorization.service.js";
import { User } from "../users/user.model.js";
import { Booking } from "./booking.model.js";

const DAY = 24 * 60 * 60 * 1000;
const utcDay = (d: Date | string) => {
  const x = new Date(d);
  return new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()));
};

async function managedProjectIds(user: AuthUser) {
  if (await can(user, "report.view.portfolio")) return null;
  const projects = await visibleProjects(user, { status: { $in: ["draft", "planned", "active", "on_hold"] } });
  const ids = [];
  for (const p of projects) if (await can(user, "project.update", { project: p })) ids.push(p._id.toString());
  return ids;
}

export async function listBookings(user: AuthUser, query: { from?: Date; to?: Date; userId?: string; projectId?: string }) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const from = query.from ?? new Date(Date.now() - 7 * DAY);
  const to = query.to ?? new Date(Date.now() + 12 * 7 * DAY);
  const filter: Record<string, any> = { orgId: user.orgId, from: { $lte: to }, to: { $gte: from } };
  if (query.userId) filter.userId = query.userId;
  if (query.projectId) filter.projectId = query.projectId;
  const visible = new Set((await visibleProjects(user, {})).map((p) => p._id.toString()));
  const managed = await managedProjectIds(user);
  const rows = await Booking.find(filter).populate("userId", "name designation capacityHoursPerWeek").populate("projectId", "code name type").sort({ from: 1 }).lean();
  return rows
    .filter((b: any) => b.userId?._id?.toString() === user.id || visible.has(b.projectId?._id?.toString()))
    .map((b: any) => ({ ...b, canEdit: managed === null || managed.includes(b.projectId?._id?.toString()) }));
}

async function check(user: AuthUser, data: any) {
  const project = await loadVisibleProject(user, data.projectId);
  if (["completed", "cancelled", "archived"].includes(project.status)) throw new HttpError(422, "This project is closed");
  await authorize(user, "project.update", { project });
  const person = await User.findOne({ _id: data.userId, orgId: user.orgId, isExternal: false, status: { $in: ["active", "invited"] } }).lean();
  if (!person) throw new HttpError(400, "Pick an active team member");
  const from = utcDay(data.from);
  const to = utcDay(data.to);
  if (to < from) throw new HttpError(400, "End date cannot be before start date");
  if (to.getTime() - from.getTime() > 366 * DAY) throw new HttpError(400, "Book at most one year at a time");
  return { project, person, from, to };
}

export async function overbooking(userId: any, from: Date, to: Date, excludeId?: string) {
  const person = await User.findById(userId).select("capacityHoursPerWeek").lean();
  const capacity = person?.capacityHoursPerWeek ?? 40;
  const others = await Booking.find({ userId, from: { $lte: to }, to: { $gte: from }, ...(excludeId ? { _id: { $ne: excludeId } } : {}) }).lean();
  let peak = 0;
  for (let d = new Date(from); d <= to; d = new Date(d.getTime() + 7 * DAY)) {
    const total = others.filter((b) => b.from <= d && b.to >= d).reduce((s, b) => s + b.hoursPerWeek, 0);
    peak = Math.max(peak, total);
  }
  return { capacity, peak };
}

export async function createBooking(user: AuthUser, data: any) {
  const { project, person, from, to } = await check(user, data);
  const load = await overbooking(person._id, from, to);
  const booking = await Booking.create({ orgId: user.orgId, userId: person._id, projectId: project._id, from, to, hoursPerWeek: data.hoursPerWeek, status: data.status ?? "confirmed", note: data.note, createdBy: user.id });
  await recordAudit({ user, action: "booking.created", entityType: "Booking", entityId: booking._id, projectId: project._id, metadata: { userId: person._id, hoursPerWeek: data.hoursPerWeek } });
  if (person._id.toString() !== user.id) {
    await notify({ userIds: [person._id], orgId: user.orgId, type: "general", title: `${user.name} booked you on ${project.code} for ${data.hoursPerWeek}h/week (${from.toISOString().slice(0, 10)} to ${to.toISOString().slice(0, 10)})`, projectId: project._id, email: false });
  }
  const total = load.peak + data.hoursPerWeek;
  return { ...booking.toObject(), warning: total > load.capacity ? `${person.name} is booked ${total}h/week at peak against ${load.capacity}h capacity` : undefined };
}

export async function updateBooking(user: AuthUser, bookingId: string, data: any) {
  const booking = await Booking.findOne({ _id: bookingId, orgId: user.orgId });
  if (!booking) throw new HttpError(404, "Booking not found");
  const merged = { projectId: booking.projectId.toString(), userId: booking.userId.toString(), from: booking.from, to: booking.to, hoursPerWeek: booking.hoursPerWeek, ...data };
  await check(user, { ...merged, projectId: booking.projectId.toString() });
  if (data.projectId && data.projectId !== booking.projectId.toString()) await check(user, merged);
  booking.set({ projectId: merged.projectId, userId: merged.userId, from: utcDay(merged.from), to: utcDay(merged.to), hoursPerWeek: merged.hoursPerWeek, status: data.status ?? booking.status, note: data.note ?? booking.note });
  await booking.save();
  await recordAudit({ user, action: "booking.updated", entityType: "Booking", entityId: booking._id, projectId: booking.projectId });
  const load = await overbooking(booking.userId, booking.from, booking.to, booking._id.toString());
  const total = load.peak + booking.hoursPerWeek;
  return { ...booking.toObject(), warning: total > load.capacity ? `Booked ${total}h/week at peak against ${load.capacity}h capacity` : undefined };
}

export async function deleteBooking(user: AuthUser, bookingId: string) {
  const booking = await Booking.findOne({ _id: bookingId, orgId: user.orgId });
  if (!booking) throw new HttpError(404, "Booking not found");
  const project = await Project.findById(booking.projectId).lean();
  await authorize(user, "project.update", { project });
  await booking.deleteOne();
  await recordAudit({ user, action: "booking.deleted", entityType: "Booking", entityId: booking._id, projectId: booking.projectId });
}

export async function bookedHours(orgId: any, userIds: any[], from: Date, to: Date) {
  return Booking.find({ orgId, userId: { $in: userIds }, from: { $lt: to }, to: { $gte: from } }).populate("projectId", "code").lean();
}
