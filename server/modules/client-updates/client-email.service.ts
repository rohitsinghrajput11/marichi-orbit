import { createHash, randomBytes } from "node:crypto";
import { AuthToken } from "../auth/auth-token.model.js";
import { Milestone } from "../milestones/milestone.model.js";
import { deliverEmail } from "../notifications/mailer.js";
import { Project } from "../projects/project.model.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { User } from "../users/user.model.js";
import { WorkItem } from "../work-items/work-item.model.js";

const DAY = 24 * 60 * 60 * 1000;
const appUrl = () => process.env.APP_BASE_URL ?? "http://localhost:3000";

export const hashLink = (token: string) => createHash("sha256").update(token).digest("hex");

async function createLink(userId: any, purpose: "deliverable_review" | "feedback", data: Record<string, any>, days: number) {
  const token = randomBytes(32).toString("base64url");
  await AuthToken.create({ userId, purpose, tokenHash: hashLink(token), expiresAt: new Date(Date.now() + days * DAY), data });
  return token;
}

export async function clientRecipients(project: any) {
  if (!project.clientId) return [];
  const bindings = await RoleBinding.find({
    roleCode: "CL",
    status: "active",
    $or: [{ projectId: project._id }, { scopeType: "client", scopeId: project.clientId }],
  })
    .select("userId")
    .lean();
  return User.find({ _id: { $in: bindings.map((b) => b.userId) }, status: "active", isExternal: true, clientId: project.clientId }).select("name email").lean();
}

export async function sendReviewLinks(project: any, deliverable: any, note?: string) {
  const users = await clientRecipients(project);
  for (const u of users) {
    const token = await createLink(u._id, "deliverable_review", { deliverableId: deliverable._id.toString() }, 14);
    await deliverEmail(
      u.email,
      `${project.code}: "${deliverable.title}" is ready for your review`,
      [
        `Hi ${u.name},`,
        `The deliverable "${deliverable.title}" for ${project.name} is ready for your review.`,
        note ? `Note from the team:\n${note}` : "",
        `Review and approve or request changes here (no login needed):\n${appUrl()}/review?token=${token}`,
        `Or open it in your portal:\n${appUrl()}/work-items/${deliverable._id}`,
        "This link works for 14 days.",
      ]
        .filter(Boolean)
        .join("\n\n")
    );
  }
  return users.length;
}

export async function requestFeedback(projectId: any, milestoneId?: any) {
  const project = await Project.findById(projectId).lean();
  if (!project || project.type !== "service" || !project.clientId) return 0;
  const milestone = milestoneId ? await Milestone.findById(milestoneId).lean() : null;
  if (milestoneId && (!milestone || milestone.kind === "phase")) return 0;
  const subject = milestone ? `milestone "${milestone.name}"` : `project ${project.name}`;
  const users = await clientRecipients(project);
  for (const u of users) {
    const token = await createLink(u._id, "feedback", { projectId: project._id.toString(), milestoneId: milestone?._id.toString() }, 30);
    await deliverEmail(
      u.email,
      `How did we do? ${project.code} ${milestone ? milestone.name : "is complete"}`,
      [
        `Hi ${u.name},`,
        `We've completed the ${subject}. We'd love to hear how it went.`,
        `Rate us in one click (takes 10 seconds):\n${appUrl()}/feedback?token=${token}`,
        "Thank you!",
      ].join("\n\n")
    );
  }
  return users.length;
}

export async function buildClientReport(project: any) {
  const since = new Date(Date.now() - 7 * DAY);
  const shared: Record<string, any> = { projectId: project._id, archivedAt: null, visibility: "shared" };
  const [total, done, completed, milestones, reviews] = await Promise.all([
    WorkItem.countDocuments({ ...shared, status: { $ne: "cancelled" } }),
    WorkItem.countDocuments({ ...shared, status: { $in: ["done", "accepted"] } }),
    WorkItem.find({ ...shared, status: { $in: ["done", "accepted"] }, completedAt: { $gte: since } }).select("key title").sort({ completedAt: -1 }).limit(20).lean(),
    Milestone.find({ projectId: project._id, kind: "milestone", status: { $in: ["pending", "in_progress"] }, dueDate: { $lte: new Date(Date.now() + 14 * DAY) } }).select("name dueDate").sort({ dueDate: 1 }).lean(),
    WorkItem.find({ ...shared, type: "deliverable", status: "submitted_to_client" }).select("title").lean(),
  ]);
  const percent = total ? Math.round((done / total) * 100) : 0;
  const date = (d?: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "no date");
  const health: Record<string, string> = { on_track: "On track", at_risk: "At risk", off_track: "Off track" };
  const lines = [
    `Weekly update for ${project.code} ${project.name}`,
    `Progress: ${done} of ${total} tasks done (${percent}%)${project.health?.status ? `\nStatus: ${health[project.health.status] ?? project.health.status}` : ""}${project.dueDate ? `\nTarget date: ${date(project.dueDate)}` : ""}`,
    completed.length ? `Completed this week:\n${completed.map((c) => `- ${c.key} ${c.title}`).join("\n")}` : "Completed this week: nothing new marked done",
    milestones.length ? `Coming up in the next 2 weeks:\n${milestones.map((m) => `- ${m.name} (due ${date(m.dueDate)})`).join("\n")}` : "",
    reviews.length ? `Waiting for your review:\n${reviews.map((r) => `- ${r.title}`).join("\n")}` : "",
    `Open your portal for details:\n${appUrl()}/projects/${project._id}`,
  ];
  return { subject: `${project.code} weekly update: ${percent}% complete`, body: lines.filter(Boolean).join("\n\n"), percent, completed: completed.length };
}

export async function sendClientReport(project: any) {
  const users = await clientRecipients(project);
  if (users.length === 0) return 0;
  const report = await buildClientReport(project);
  for (const u of users) await deliverEmail(u.email, report.subject, `Hi ${u.name},\n\n${report.body}`);
  await Project.updateOne({ _id: project._id }, { clientReportSentAt: new Date() });
  return users.length;
}

export async function weeklyClientReports() {
  const projects = await Project.find({ type: "service", clientId: { $ne: null }, status: { $in: ["active", "on_hold"] }, clientReports: { $ne: false } }).lean();
  let sent = 0;
  for (const project of projects) {
    try {
      sent += await sendClientReport(project);
    } catch (err) {
      console.error(`Client report for ${project.code} failed`, err);
    }
  }
  return sent;
}
