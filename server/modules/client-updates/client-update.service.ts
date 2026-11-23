import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { Attachment } from "../attachments/attachment.model.js";
import { AuthToken } from "../auth/auth-token.model.js";
import { recordAudit } from "../audit/audit.service.js";
import { decideDeliverable } from "../deliverables/deliverable.service.js";
import { DeliverableReview } from "../deliverables/deliverable-review.model.js";
import { Milestone } from "../milestones/milestone.model.js";
import { notify } from "../notifications/notification.service.js";
import { Project } from "../projects/project.model.js";
import { authorize, loadVisibleProject } from "../roles/authorization.service.js";
import { User } from "../users/user.model.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { buildClientReport, hashLink, sendClientReport } from "./client-email.service.js";
import { Feedback } from "./feedback.model.js";

async function loadLink(token: string, purpose: "deliverable_review" | "feedback") {
  const record = await AuthToken.findOne({ tokenHash: hashLink(token), purpose, expiresAt: { $gt: new Date() } }).lean();
  if (!record) throw new HttpError(404, "This link is invalid or has expired");
  const user = await User.findOne({ _id: record.userId, status: "active", isExternal: true }).lean();
  if (!user) throw new HttpError(404, "This link is invalid or has expired");
  return { record, user };
}

function asAuthUser(user: any): AuthUser {
  return {
    id: user._id.toString(),
    orgId: user.orgId.toString(),
    name: user.name,
    email: user.email,
    isExternal: true,
    clientId: user.clientId?.toString() ?? null,
    isClientAdmin: !!user.isClientAdmin,
    department: null,
    sessionId: "email-link",
  };
}

export async function getReviewLink(token: string) {
  const { record, user } = await loadLink(token, "deliverable_review");
  const deliverable = await WorkItem.findOne({ _id: record.data?.deliverableId, orgId: user.orgId, visibility: "shared" }).lean();
  if (!deliverable) throw new HttpError(404, "This deliverable is no longer available");
  const project = await Project.findById(deliverable.projectId).select("code name").lean();
  const review = await DeliverableReview.findOne({ deliverableId: deliverable._id }).sort({ createdAt: -1 }).lean();
  const attachments = review?.attachmentIds?.length ? await Attachment.find({ _id: { $in: review.attachmentIds }, deletedAt: null }).select("fileName size").lean() : [];
  return {
    reviewer: user.name,
    project: { code: project?.code, name: project?.name },
    deliverable: { _id: deliverable._id, key: deliverable.key, title: deliverable.title, description: deliverable.description, dueDate: deliverable.dueDate, status: deliverable.status },
    note: review?.note,
    attachments: attachments.map((a) => ({ fileName: a.fileName, size: a.size })),
    pending: deliverable.status === "submitted_to_client" && review?.decision === "pending" && !record.usedAt,
    decision: review?.decision,
  };
}

export async function decideByLink(token: string, data: { decision: "accepted" | "rejected"; reason?: string }) {
  const { record, user } = await loadLink(token, "deliverable_review");
  if (record.usedAt) throw new HttpError(409, "This link has already been used");
  const result = await decideDeliverable(asAuthUser(user), record.data.deliverableId, data);
  await AuthToken.updateOne({ _id: record._id }, { usedAt: new Date() });
  return { decision: result.decision };
}

export async function getFeedbackLink(token: string) {
  const { record } = await loadLink(token, "feedback");
  const project = await Project.findById(record.data?.projectId).select("code name").lean();
  const milestone = record.data?.milestoneId ? await Milestone.findById(record.data.milestoneId).select("name").lean() : null;
  if (!project) throw new HttpError(404, "This link is invalid or has expired");
  return { project: { code: project.code, name: project.name }, milestone: milestone?.name, submitted: !!record.usedAt };
}

export async function submitFeedback(token: string, data: { rating: number; comment?: string }) {
  const { record, user } = await loadLink(token, "feedback");
  const claimed = await AuthToken.findOneAndUpdate({ _id: record._id, usedAt: null }, { usedAt: new Date() });
  if (!claimed) throw new HttpError(409, "Thanks, your feedback was already recorded");
  const project = await Project.findById(record.data.projectId).lean();
  if (!project) throw new HttpError(404, "Project not found");
  const feedback = await Feedback.create({
    orgId: project.orgId,
    projectId: project._id,
    milestoneId: record.data.milestoneId,
    clientId: project.clientId,
    userId: user._id,
    rating: data.rating,
    comment: data.comment,
  });
  await recordAudit({ orgId: project.orgId, action: "client.feedback", entityType: "Project", entityId: project._id, projectId: project._id, metadata: { rating: data.rating } });
  await notify({
    userIds: [project.projectManagerId, project.ownerId],
    orgId: project.orgId,
    type: "general",
    title: `${project.code}: ${user.name} rated ${"★".repeat(data.rating)}${"☆".repeat(5 - data.rating)}${data.comment ? ` - "${data.comment.slice(0, 120)}"` : ""}`,
    projectId: project._id,
  });
  return { _id: feedback._id };
}

export async function listFeedback(user: AuthUser, projectId: string) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const project = await loadVisibleProject(user, projectId);
  const items = await Feedback.find({ projectId: project._id }).populate("userId", "name").populate("milestoneId", "name").sort({ createdAt: -1 }).limit(50).lean();
  const average = items.length ? Math.round((items.reduce((s, f) => s + f.rating, 0) / items.length) * 10) / 10 : null;
  return { average, count: items.length, items };
}

export async function previewClientReport(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "project.update", { project });
  if (project.type !== "service" || !project.clientId) throw new HttpError(422, "Client reports are for service projects with a client");
  return buildClientReport(project);
}

export async function sendClientReportNow(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "project.update", { project });
  if (project.type !== "service" || !project.clientId) throw new HttpError(422, "Client reports are for service projects with a client");
  const sent = await sendClientReport(project);
  if (sent === 0) throw new HttpError(422, "No active client users have access to this project");
  await recordAudit({ user, action: "project.client_report_sent", entityType: "Project", entityId: project._id, projectId: project._id, metadata: { recipients: sent } });
  return { sent };
}
