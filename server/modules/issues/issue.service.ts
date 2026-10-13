import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { notify } from "../notifications/notification.service.js";
import { authorize, loadVisibleProject } from "../roles/authorization.service.js";
import { Issue } from "./issue.model.js";

async function projectFor(user: AuthUser, projectId: string) {
  if (user.isExternal) throw new HttpError(404, "Project not found");
  return loadVisibleProject(user, projectId);
}

export async function listIssues(user: AuthUser, projectId: string, query: any) {
  const project = await projectFor(user, projectId);
  const filter: Record<string, any> = { projectId: project._id };
  if (query.status) filter.status = query.status;
  if (query.severity) filter.severity = query.severity;
  return Issue.find(filter).populate("ownerId", "name").populate("assigneeId", "name").sort({ createdAt: -1 }).lean();
}

export async function createIssue(user: AuthUser, projectId: string, data: any) {
  const project = await projectFor(user, projectId);
  await authorize(user, "risk.manage", { project, subjectUserId: data.ownerId });
  const issue = await Issue.create({ ...data, orgId: user.orgId, projectId: project._id, createdBy: user.id });
  await recordAudit({ user, action: "issue.created", entityType: "Issue", entityId: issue._id, projectId: project._id });
  if (issue.assigneeId) {
    await notify({ userIds: [issue.assigneeId], orgId: user.orgId, type: "general", title: `Issue assigned to you: ${issue.title}`, entityType: "Issue", entityId: issue._id, projectId: project._id, skipUserId: user.id });
  }
  return issue;
}

async function loadIssue(user: AuthUser, issueId: string) {
  const issue = await Issue.findOne({ _id: issueId, orgId: user.orgId });
  if (!issue) throw new HttpError(404, "Issue not found");
  const project = await projectFor(user, issue.projectId.toString());
  return { issue, project };
}

export async function updateIssue(user: AuthUser, issueId: string, data: any) {
  const { issue, project } = await loadIssue(user, issueId);
  await authorize(user, "risk.manage", { project, subjectUserId: issue.ownerId?.toString() });
  if (data.status === "resolved" && !data.resolution && !issue.resolution) throw new HttpError(400, "A resolution is required to resolve an issue");
  const before = issue.toObject();
  for (const field of ["title", "description", "severity", "status", "ownerId", "assigneeId", "resolution", "dueDate"]) {
    if (data[field] !== undefined) issue.set(field, data[field]);
  }
  await issue.save();
  await recordAudit({ user, action: "issue.updated", entityType: "Issue", entityId: issue._id, projectId: project._id, before, after: issue.toObject() });
  return issue;
}

export async function deleteIssue(user: AuthUser, issueId: string) {
  const { issue, project } = await loadIssue(user, issueId);
  await authorize(user, "risk.manage", { project, subjectUserId: issue.ownerId?.toString() });
  await issue.deleteOne();
  await recordAudit({ user, action: "issue.deleted", entityType: "Issue", entityId: issue._id, projectId: project._id, before: issue.toObject() });
}
