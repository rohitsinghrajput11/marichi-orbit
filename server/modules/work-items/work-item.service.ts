import { Types } from "mongoose";
import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { Attachment } from "../attachments/attachment.model.js";
import { Comment } from "../comments/comment.model.js";
import { Milestone } from "../milestones/milestone.model.js";
import { notify } from "../notifications/notification.service.js";
import { Organization } from "../organizations/organization.model.js";
import { Project } from "../projects/project.model.js";
import { customFieldDefs, validateCustomFields } from "../projects/project.service.js";
import { Release } from "../releases/release.model.js";
import { authorize, can, loadVisibleProject, matchingGrants, visibleProjects, workItemFilter } from "../roles/authorization.service.js";
import { Sprint } from "../sprints/sprint.model.js";
import { TimeLog } from "../time-logs/time-log.model.js";
import { User } from "../users/user.model.js";
import { WorkItemDependency } from "./work-item-dependency.model.js";
import { WorkItemHistory } from "./work-item-history.model.js";
import { WorkItem } from "./work-item.model.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { Client } from "../clients/client.model.js";
import { sendEmail } from "../notifications/notification.service.js";

export const ALLOWED_PARENTS: Record<string, Record<string, (string | null)[]>> = {
  product: {
    epic: [null],
    user_story: [null, "epic"],
    feature: [null, "epic"],
    task: [null, "epic", "user_story", "feature"],
    subtask: ["task", "bug"],
    bug: [null, "user_story", "feature"],
  },
  service: {
    deliverable: [null],
    task: [null, "deliverable"],
    subtask: ["task", "bug"],
    bug: [null, "deliverable"],
    client_request: [null],
  },
};

const OPEN_DONE = ["done", "accepted", "cancelled"];

export const TRANSITIONS: Record<string, string[]> = {
  backlog: ["todo", "in_progress", "done", "blocked", "cancelled"],
  todo: ["backlog", "in_progress", "done", "blocked", "cancelled"],
  in_progress: ["todo", "in_review", "done", "blocked", "cancelled"],
  in_review: ["in_progress", "done", "blocked", "cancelled"],
  blocked: ["backlog", "todo", "in_progress", "cancelled"],
  done: ["todo", "in_progress"],
  cancelled: ["backlog"],
  rejected: ["in_progress", "cancelled"],
  submitted_to_client: [],
  accepted: [],
};

const OPEN = { $nin: ["done", "cancelled", "accepted"] };
const TRACKED_FIELDS = [
  "title",
  "recurrence",
  "description",
  "status",
  "priority",
  "assigneeId",
  "startDate",
  "dueDate",
  "estimateHours",
  "storyPoints",
  "visibility",
  "sprintId",
  "releaseId",
  "milestoneId",
  "parentId",
  "clientId",
  "labels",
  "billable",
  "acceptanceCriteria",
  "checklist",
  "blockedReason",
  "blockedByUserId",
  "blockedByEmail",
  "blockedByName",
  "clientEmail",
  "clientDeliverableNote",
  "deliverableAttachmentId",
  "severity",
  "customFields",
];

const MAX_DEPTH = 4;
const PRIORITY_ORDER = ["critical", "high", "medium", "low"];

function toAuthUser(u: any): AuthUser {
  return {
    id: u._id.toString(),
    orgId: u.orgId.toString(),
    name: u.name,
    email: u.email,
    isExternal: u.isExternal,
    clientId: u.clientId ? u.clientId.toString() : null,
    isClientAdmin: u.isClientAdmin,
    department: u.department ?? null,
    sessionId: "",
  };
}

const same = (a: any, b: any) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export async function loadWorkItem(user: AuthUser, workItemId: string) {
  const workItem = await WorkItem.findOne({ _id: workItemId, orgId: user.orgId }).lean();
  if (!workItem) throw new HttpError(404, "Work item not found");
  const project = await Project.findById(workItem.projectId).lean();
  if (!project || !(await can(user, "task.view", { project, workItem }))) throw new HttpError(404, "Work item not found");
  return { workItem, project };
}

export function sanitizeWorkItem(user: AuthUser, item: any) {
  if (!user.isExternal) return item;
  const { estimateHours, storyPoints, labels, customFields, needsReassignment, ...rest } = item;
  return rest;
}

async function writeHistory(user: AuthUser | null, item: any, changes: { field: string; oldValue: any; newValue: any }[], action = "updated") {
  if (changes.length === 0 && action === "updated") return;
  await WorkItemHistory.create({ workItemId: item._id, projectId: item.projectId, actorId: user?.id, action, changes });
}

async function assertAssignable(project: any, assigneeId: string) {
  const assignee = await User.findOne({ _id: assigneeId, orgId: project.orgId, status: "active" }).lean();
  if (!assignee || !(await can(toAuthUser(assignee), "project.view", { project }))) {
    throw new HttpError(400, "Assignee must be an active member of the project");
  }
  return assignee;
}

async function validateParent(project: any, type: string, parentId?: string | null, selfId?: string) {
  const allowed = ALLOWED_PARENTS[project.type]![type];
  if (!allowed) throw new HttpError(422, `${type} items are not allowed in ${project.type} projects`);
  if (!parentId) {
    if (!allowed.includes(null)) throw new HttpError(422, `${type} items must have a parent`);
    return { ancestorIds: [], depth: project.type === "service" ? 2 : 1 };
  }
  const parent = await WorkItem.findOne({ _id: parentId, projectId: project._id }).lean();
  if (!parent) throw new HttpError(400, "Parent must belong to the same project");
  if (!allowed.includes(parent.type)) throw new HttpError(422, `A ${type} cannot be placed under a ${parent.type}`);
  if (selfId && (parent._id.toString() === selfId || parent.ancestorIds.some((a) => a.toString() === selfId))) {
    throw new HttpError(422, "An item cannot be moved under itself or its descendants");
  }
  const depth = parent.depth + 1;
  if (depth > MAX_DEPTH) throw new HttpError(422, `Maximum hierarchy depth is ${MAX_DEPTH}`);
  return { ancestorIds: [...parent.ancestorIds, parent._id], depth };
}

async function validateLinks(project: any, data: any) {
  if (data.sprintId) {
    if (project.type !== "product") throw new HttpError(422, "Sprints only apply to product projects");
    const sprint = await Sprint.findOne({ _id: data.sprintId, projectId: project._id, status: { $ne: "completed" } }).lean();
    if (!sprint) throw new HttpError(400, "Sprint not found or already closed");
  }
  if (data.releaseId) {
    if (project.type !== "product") throw new HttpError(422, "Releases only apply to product projects");
    if (!(await Release.exists({ _id: data.releaseId, projectId: project._id }))) throw new HttpError(400, "Release not found");
  }
  if (data.milestoneId && !(await Milestone.exists({ _id: data.milestoneId, projectId: project._id }))) {
    throw new HttpError(400, "Milestone not found");
  }
}

async function nextKey(projectId: any) {
  const project = await Project.findOneAndUpdate({ _id: projectId }, { $inc: { taskSequence: 1 } }, { returnDocument: "after" });
  if (!project!.typeLockedAt) await Project.updateOne({ _id: projectId }, { typeLockedAt: new Date() });
  return `${project!.code}-${project!.taskSequence}`;
}

export async function createWorkItem(user: AuthUser, projectId: string, data: any, skipNotify = false) {
  const project = await loadVisibleProject(user, projectId);
  const isRequest = data.type === "client_request";
  await authorize(user, isRequest ? "request.create" : "task.create", { project });
  if (project.type === "service" && !data.dueDate) throw new HttpError(400, "Due date is required for all work items");

  const hierarchy = await validateParent(project, data.type, data.parentId);
  await validateLinks(project, data);
  await validateCustomFields(user.orgId, project.type, data.customFields, "work_item");
  if (data.clientId) {
    const client = await Client.findOne({ _id: data.clientId, orgId: project.orgId, status: "active" }).select("_id").lean();
    if (!client) throw new HttpError(400, "The selected client was not found or is inactive");
    if (project.clientId && project.clientId.toString() !== data.clientId.toString()) {
      throw new HttpError(400, "The selected client must match the project client");
    }
  }

  if (data.startDate && data.dueDate && new Date(data.dueDate) < new Date(data.startDate)) throw new HttpError(400, "Due date cannot be before start date");

  if (data.assigneeId) {
    await assertAssignable(project, data.assigneeId);
    await authorize(user, "task.assign", { project, subjectUserId: data.assigneeId });
  }
  if (data.visibility === "shared" && !isRequest) await authorize(user, "task.share", { project });

  const billingModel = project.serviceDetails?.billingModel;
  const item = await WorkItem.create({
    ...data,
    clientId: data.clientId ?? project.clientId,
    key: await nextKey(project._id),
    orgId: user.orgId,
    projectId: project._id,
    ancestorIds: hierarchy.ancestorIds,
    depth: hierarchy.depth,
    status: isRequest ? "backlog" : data.status && ["backlog", "todo"].includes(data.status) ? data.status : "todo",
    visibility: isRequest ? "shared" : data.visibility ?? "internal",
    billable: project.type === "service" ? data.billable ?? ["time_and_material", "retainer"].includes(billingModel ?? "") : undefined,
    acceptanceCriteria: (data.acceptanceCriteria ?? []).map((text: string) => ({ text })),
    checklist: (data.checklist ?? []).map((text: string) => ({ text })),
    reporterId: user.id,
    watcherIds: [user.id],
    createdBy: user.id,
  });

  await writeHistory(user, item, TRACKED_FIELDS.filter((f) => (item as any)[f] !== undefined).map((f) => ({ field: f, oldValue: null, newValue: (item as any)[f] })), "created");

  if (!skipNotify) {
    if (item.assigneeId) {
      await notify({ userIds: [item.assigneeId], orgId: user.orgId, type: "task_assigned", title: `${item.key} assigned to you: ${item.title}`, entityType: "WorkItem", entityId: item._id, projectId: project._id, skipUserId: user.id });
    }
    if (isRequest) {
      await notify({ userIds: [project.projectManagerId], orgId: user.orgId, type: "general", title: `New client request ${item.key}: ${item.title}`, entityType: "WorkItem", entityId: item._id, projectId: project._id });
    }
  }
  return item;
}

async function isReviewer(user: AuthUser, project: any, workItem: any) {
  const grants = await matchingGrants(user, "task.update", { project, workItem });
  return grants.some((g) => !g.conditions.includes("own_item") && !g.conditions.includes("assigned_only"));
}

async function assertWipLimit(project: any, status: string) {
  const limit = Number(project.wipLimits?.[status] ?? 0);
  if (!limit) return;
  const count = await WorkItem.countDocuments({ projectId: project._id, status, archivedAt: null });
  if (count >= limit) throw new HttpError(409, `WIP limit reached for ${status}`);
}

async function validateTransition(user: AuthUser, project: any, item: any, next: string, data: any) {
  if (!TRANSITIONS[item.status]!.includes(next)) throw new HttpError(422, `Cannot move from ${item.status} to ${next}`);
  const assignee = data.assigneeId !== undefined ? data.assigneeId : item.assigneeId;
  if (next === "in_progress" && !assignee) throw new HttpError(422, "Assign the item before moving it to In Progress");
  if (next === "blocked" && !data.blockedReason) throw new HttpError(422, "A reason is required to block an item");
  if (next === "cancelled") await authorize(user, "task.delete", { project, workItem: item });
  if (next === "done") {
    if (item.type === "deliverable") throw new HttpError(422, "Deliverables are completed through client acceptance");
    if (!(await isReviewer(user, project, item))) throw new HttpError(403, "Only a reviewer (Team Lead or PM) can move items to Done");
    const org = await Organization.findById(project.orgId).lean();
    if (org?.requireSubtasksDoneForDone) {
      const open = await WorkItem.countDocuments({ parentId: item._id, status: OPEN, archivedAt: null });
      if (open > 0) throw new HttpError(422, `${open} sub-item(s) are not done`);
    }
    const criteria = data.acceptanceCriteria ?? item.acceptanceCriteria;
    if (org?.requireAcceptanceCriteriaForDone && criteria.some((c: any) => !c.done)) {
      throw new HttpError(422, "All acceptance criteria must be ticked");
    }
  }
}

export async function updateWorkItem(user: AuthUser, workItemId: string, data: any) {
  const { workItem, project } = await loadWorkItem(user, workItemId);
  await authorize(user, "task.update", { project, workItem });
  const item = await WorkItem.findById(workItemId);
  if (!item) throw new HttpError(404, "Work item not found");
  if (item.archivedAt) throw new HttpError(422, "Archived items cannot be edited");

  if (data.assigneeId !== undefined && data.assigneeId?.toString() !== item.assigneeId?.toString()) {
    if (data.assigneeId) await assertAssignable(project, data.assigneeId);
    await authorize(user, "task.assign", { project, workItem, subjectUserId: data.assigneeId ?? undefined });
  }
  if (data.visibility !== undefined && data.visibility !== item.visibility) await authorize(user, "task.share", { project, workItem });
  if (data.status && data.status !== item.status) {
    await validateTransition(user, project, workItem, data.status, data);
    await assertWipLimit(project, data.status);
  }
  if (data.blockedByUserId || data.blockedByEmail) {
    const blocker = await User.findOne({ ...(data.blockedByUserId ? { _id: data.blockedByUserId } : { email: data.blockedByEmail.toLowerCase() }), orgId: user.orgId, status: "active" }).select("_id email").lean();
    if (!blocker) throw new HttpError(400, "The blocker must be an active organization user");
    data.blockedByUserId = blocker._id;
    data.blockedByEmail = blocker.email;
  } else if (data.status === "blocked" && data.blockedByUserId === null) {
    data.blockedByEmail = null;
  }
  if (data.parentId !== undefined && data.parentId?.toString() !== item.parentId?.toString()) {
    const hierarchy = await validateParent(project, item.type, data.parentId, workItemId);
    const shift = hierarchy.depth - item.depth;
    const descendants = await WorkItem.find({ ancestorIds: item._id }).lean();
    if (descendants.some((d) => d.depth + shift > MAX_DEPTH)) throw new HttpError(422, `Maximum hierarchy depth is ${MAX_DEPTH}`);
    for (const descendant of descendants) {
      const index = descendant.ancestorIds.findIndex((a) => a.toString() === workItemId);
      await WorkItem.updateOne(
        { _id: descendant._id },
        { ancestorIds: [...hierarchy.ancestorIds, item._id, ...descendant.ancestorIds.slice(index + 1)], depth: descendant.depth + shift }
      );
    }
    item.ancestorIds = hierarchy.ancestorIds as any;
    item.depth = hierarchy.depth;
  }
  if (data.clientId !== undefined && data.clientId) {
    const client = await Client.findOne({ _id: data.clientId, orgId: project.orgId, status: "active" }).select("_id").lean();
    if (!client) throw new HttpError(400, "The selected client was not found or is inactive");
    if (project.clientId && project.clientId.toString() !== data.clientId.toString()) {
      throw new HttpError(400, "The selected client must match the project client");
    }
  }
  if (data.deliverableAttachmentId) {
    const attachment = await Attachment.exists({ _id: data.deliverableAttachmentId, projectId: project._id, deletedAt: null });
    if (!attachment) throw new HttpError(400, "The deliverable attachment was not found on this project");
  }
  await validateLinks(project, data);
  if (data.customFields !== undefined) {
    if (user.isExternal) throw new HttpError(403, "Clients cannot edit custom fields");
    await validateCustomFields(user.orgId, project.type, data.customFields, "work_item");
  }
  const startDate = data.startDate !== undefined ? data.startDate : item.startDate;
  const dueDate = data.dueDate !== undefined ? data.dueDate : item.dueDate;
  if (startDate && dueDate && new Date(dueDate) < new Date(startDate)) throw new HttpError(400, "Due date cannot be before start date");

  const changes: { field: string; oldValue: any; newValue: any }[] = [];
  const previousAssignee = item.assigneeId?.toString();
  for (const field of TRACKED_FIELDS) {
    if (data[field] === undefined) continue;
    const oldValue = (item as any).toObject()[field];
    let value = data[field];
    if (field === "acceptanceCriteria" || field === "checklist") value = value.map((c: any) => (typeof c === "string" ? { text: c, done: false } : c));
    item.set(field, value);
    const newValue = (item as any).toObject()[field];
    if (!same(oldValue, newValue)) changes.push({ field, oldValue, newValue });
  }
  if (data.status === "done") item.completedAt = new Date();
  if (data.status && data.status !== "done") item.completedAt = undefined as any;
  if (data.assigneeId) item.needsReassignment = false;
  if (data.deliverableAttachmentId && item.visibility === "internal") {
    item.set("visibility", "shared");
    changes.push({ field: "visibility", oldValue: "internal", newValue: "shared" });
  }
  await item.save();
  await writeHistory(user, item, changes);

  const newAssignee = item.assigneeId?.toString();
  if (previousAssignee !== newAssignee) {
    if (newAssignee) await notify({ userIds: [newAssignee], orgId: user.orgId, type: "task_assigned", title: `${item.key} assigned to you: ${item.title}`, entityType: "WorkItem", entityId: item._id, projectId: project._id, skipUserId: user.id });
    if (previousAssignee) await notify({ userIds: [previousAssignee], orgId: user.orgId, type: "task_unassigned", title: `${item.key} was reassigned`, entityType: "WorkItem", entityId: item._id, projectId: project._id, skipUserId: user.id });
  }
  if (changes.length > 0) {
    await notifyWatchers(user, item, project, `${item.key} updated: ${changes.map((c) => c.field).join(", ")}`, changes.some((c) => c.field === "status") ? "status_changed" : "general");
  }
  if (item.status === "done" && workItem.status !== "done") {
    await notifyClientMembersOfCompletion(user, item, project);
    await createNextOccurrence(user, item, project);
  }
  if (item.status === "blocked" && workItem.status !== "blocked") {
    if (item.blockedByUserId) {
      await notify({
        userIds: [item.blockedByUserId],
        orgId: user.orgId,
        type: "work_item_blocked",
        title: `${item.key} needs your help: ${item.title}`,
        message: `${item.key} is blocked${item.blockedReason ? `: ${item.blockedReason}` : "."}`,
        entityType: "WorkItem",
        entityId: item._id,
        projectId: project._id,
        skipUserId: user.id,
      });
    }
    let emailTo = item.blockedByEmail?.toLowerCase();
    const recipientName = item.blockedByName || "Team Member";
    if (emailTo && item.blockedByUserId) {
      const blockedUser = await User.findById(item.blockedByUserId).select("email").lean();
      if (blockedUser?.email?.toLowerCase() === emailTo) emailTo = undefined;
    }
    if (emailTo) {
      const subject = `Action Required: Blocker on ${item.key} · ${item.title}`;
      const body = `Hi ${recipientName},\n\nYou have been listed as the person who can help unblock task "${item.title}" (${item.key}) in project "${project.name}".\n\nBlocker Reason:\n"${item.blockedReason || "No details provided"}"\n\nFlagged by: ${user.name || user.email}\n\nPlease review and help unblock this task:\n${process.env.APP_BASE_URL ?? "http://localhost:3000"}/work-items/${item._id}\n\nThank you!`;
      await sendEmail(emailTo, subject, body);
    }
  }
  return item;
}

function shiftDate(date: Date, recurrence: { frequency: string; interval?: number | null }) {
  const next = new Date(date);
  const step = recurrence.interval ?? 1;
  if (recurrence.frequency === "daily") next.setUTCDate(next.getUTCDate() + step);
  else if (recurrence.frequency === "weekly") next.setUTCDate(next.getUTCDate() + 7 * step);
  else next.setUTCMonth(next.getUTCMonth() + step);
  return next;
}

export async function createNextOccurrence(user: AuthUser, item: any, project: any) {
  if (!item.recurrence?.frequency || item.recurrenceNextId) return null;
  const today = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
  let due = item.dueDate ? shiftDate(item.dueDate, item.recurrence) : shiftDate(today, item.recurrence);
  let guard = 0;
  while (due < today && guard++ < 400) due = shiftDate(due, item.recurrence);
  if (item.recurrence.until && due > item.recurrence.until) return null;
  const start = item.startDate && item.dueDate ? new Date(due.getTime() - (item.dueDate.getTime() - item.startDate.getTime())) : undefined;
  const claimed = await WorkItem.findOneAndUpdate({ _id: item._id, recurrenceNextId: null }, { recurrenceNextId: new Types.ObjectId() }, { returnDocument: "after" });
  if (!claimed) return null;
  const next: any = await WorkItem.create({
    _id: claimed.recurrenceNextId!,
    key: await nextKey(project._id),
    title: item.title,
    description: item.description,
    type: item.type,
    status: "todo",
    priority: item.priority,
    orgId: item.orgId,
    projectId: item.projectId,
    clientId: item.clientId,
    parentId: item.parentId,
    ancestorIds: item.ancestorIds,
    depth: item.depth,
    assigneeId: item.assigneeId,
    estimateHours: item.estimateHours,
    storyPoints: item.storyPoints,
    visibility: item.visibility,
    milestoneId: item.milestoneId,
    labels: item.labels,
    billable: item.billable,
    acceptanceCriteria: (item.acceptanceCriteria ?? []).map((c: any) => ({ text: c.text, done: false })),
    checklist: (item.checklist ?? []).map((c: any) => ({ text: c.text, done: false })),
    recurrence: item.recurrence,
    startDate: start,
    dueDate: due,
    reporterId: user.id,
    watcherIds: item.watcherIds,
    createdBy: user.id,
  });
  await writeHistory(user, next, [{ field: "recurrence", oldValue: null, newValue: `Repeats ${item.recurrence.frequency}; created after ${item.key} was completed` }], "created");
  if (next.assigneeId) {
    await notify({ userIds: [next.assigneeId], orgId: user.orgId, type: "task_assigned", title: `Next ${item.recurrence.frequency} task: ${next.key} ${next.title} (due ${due.toISOString().slice(0, 10)})`, entityType: "WorkItem", entityId: next._id, projectId: project._id, skipUserId: user.id });
  }
  return next;
}

async function notifyClientMembersOfCompletion(user: AuthUser, item: any, project: any) {
  const clientId = item.clientId ?? project.clientId;
  if (!clientId) return;

  const bindings = await RoleBinding.find({
    orgId: project.orgId,
    status: "active",
    roleCode: { $in: ["CL", "CT", "GU"] },
    $or: [
      { projectId: project._id },
      { scopeType: "client", scopeId: clientId },
    ],
  })
    .select("userId")
    .lean();
  const clientUsers = await User.find({ orgId: project.orgId, clientId, isExternal: true, status: "active" }).select("_id email name").lean();
  const client = await Client.findOne({ _id: clientId, orgId: project.orgId }).select("email contacts name").lean();

  await notify({
    userIds: [...bindings.map((binding) => binding.userId), ...clientUsers.map((clientUser) => clientUser._id)],
    orgId: user.orgId,
    type: "work_item_completed",
    title: `${item.key} completed: ${item.title}`,
    message: `${item.key} in ${project.name} was marked as done. Shared files are available on the work item.`,
    entityType: "WorkItem",
    entityId: item._id,
    projectId: project._id,
    skipUserId: user.id,
  });

  const emails = new Set<string>();
  if (item.clientEmail) emails.add(item.clientEmail.toLowerCase());
  if (client?.email) emails.add(client.email.toLowerCase());
  if (Array.isArray(client?.contacts)) {
    for (const c of client.contacts) {
      if (c.email) emails.add(c.email.toLowerCase());
    }
  }
  for (const cu of clientUsers) {
    if (cu.email) emails.delete(cu.email.toLowerCase());
  }
  if (emails.size > 0) {
    const inactive = await User.find({ email: { $in: [...emails] }, status: { $ne: "active" } }).select("email").lean();
    for (const u of inactive) emails.delete(u.email.toLowerCase());
  }

  let attachmentInfo = "";
  if (item.deliverableAttachmentId) {
    const att = await Attachment.findById(item.deliverableAttachmentId).select("fileName").lean();
    if (att) {
      attachmentInfo = `\nAttached Deliverable: ${att.fileName}\nDownload: ${process.env.APP_BASE_URL ?? "http://localhost:3000"}/api/v1/attachments/${att._id}/download\n`;
    }
  }

  const noteInfo = item.clientDeliverableNote ? `\nDeliverable Note from Team:\n"${item.clientDeliverableNote}"\n` : "";
  const subject = `Task Completed: ${item.key} · ${item.title}`;
  const body = `Hi,\n\nThe task "${item.title}" (${item.key}) in project "${project.name}" has been completed by ${user.name || "the team"}.\n${noteInfo}${attachmentInfo}\nYou can log in to your client portal to review this item and download deliverables:\n${process.env.APP_BASE_URL ?? "http://localhost:3000"}/login\n\nThank you!`;

  for (const email of emails) {
    await sendEmail(email, subject, body);
  }
}

export async function notifyWatchers(user: AuthUser, item: any, project: any, title: string, type: string) {
  const watchers = await User.find({ _id: { $in: item.watcherIds }, status: "active" }).lean();
  const recipients = [];
  for (const watcher of watchers) {
    if (watcher._id.toString() === user.id) continue;
    if (await can(toAuthUser(watcher), "task.view", { project, workItem: item })) recipients.push(watcher._id);
  }
  await notify({ userIds: recipients, orgId: user.orgId, type, title, entityType: "WorkItem", entityId: item._id, projectId: project._id });
}

export async function listWorkItems(user: AuthUser, projectId: string, query: any) {
  const project = await loadVisibleProject(user, projectId);
  const access = await workItemFilter(user, project);
  if (access === null) throw new HttpError(404, "Project not found");

  const filter: Record<string, any> = { projectId: project._id, ...access };
  if (!query.includeArchived) filter.archivedAt = null;
  if (query.status) filter.status = { $in: query.status.split(",") };
  if (query.type) filter.type = { $in: query.type.split(",") };
  if (query.priority) filter.priority = query.priority;
  if (query.assigneeId) filter.assigneeId = query.assigneeId === "none" ? null : query.assigneeId;
  if (query.sprintId) filter.sprintId = query.sprintId === "backlog" ? null : query.sprintId;
  if (query.milestoneId) filter.milestoneId = query.milestoneId;
  if (query.releaseId) filter.releaseId = query.releaseId;
  if (query.parentId) filter.parentId = query.parentId === "root" ? null : query.parentId;
  if (query.visibility) filter.visibility = query.visibility;
  if (query.label) filter.labels = query.label;
  if (query.needsReassignment !== undefined) filter.needsReassignment = query.needsReassignment ? true : { $ne: true };
  if (query.overdue) {
    filter.dueDate = { $lt: new Date() };
    filter.status = OPEN;
  }
  if (query.search) filter.$text = { $search: query.search };

  if (query.groupBy) {
    const groups = await WorkItem.aggregate([{ $match: WorkItem.where({ ...filter, projectId: project._id }).cast(WorkItem) }, { $group: { _id: `$${query.groupBy}`, count: { $sum: 1 } } }]);
    return { groupBy: query.groupBy, groups };
  }

  const sortField = query.sort?.replace("-", "") ?? "createdAt";
  if (sortField === "priority") {
    const [ranked, total] = await Promise.all([
      WorkItem.aggregate([
        { $match: WorkItem.where(filter).cast(WorkItem) },
        { $addFields: { priorityRank: { $indexOfArray: [PRIORITY_ORDER, "$priority"] } } },
        { $sort: { priorityRank: query.sort.startsWith("-") ? -1 : 1, createdAt: -1 } },
        { $skip: (query.page - 1) * query.limit },
        { $limit: query.limit },
        { $project: { priorityRank: 0 } },
      ]),
      WorkItem.countDocuments(filter),
    ]);
    const items = await WorkItem.populate(ranked, { path: "assigneeId", select: "name email" });
    return { items: items.map((i: any) => sanitizeWorkItem(user, i)), total, page: query.page, limit: query.limit };
  }
  const [items, total] = await Promise.all([
    WorkItem.find(filter)
      .sort({ [sortField]: query.sort?.startsWith("-") ? -1 : 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .populate("assigneeId", "name email")
      .lean(),
    WorkItem.countDocuments(filter),
  ]);
  return { items: items.map((i) => sanitizeWorkItem(user, i)), total, page: query.page, limit: query.limit };
}

export async function myWork(user: AuthUser, query: any) {
  const projects = await visibleProjects(user);
  const filter: Record<string, any> = { assigneeId: user.id, projectId: { $in: projects.map((p) => p._id) }, archivedAt: null };
  filter.status = query.includeDone ? { $ne: "cancelled" } : OPEN;
  const items = await WorkItem.find(filter).sort({ dueDate: 1, priority: 1 }).limit(500).lean();
  const now = new Date();
  return items.map((i) => ({
    ...sanitizeWorkItem(user, i),
    project: projects.find((p) => p._id.toString() === i.projectId.toString())?.code,
    overdue: !!i.dueDate && i.dueDate < now && !["done", "cancelled", "accepted"].includes(i.status),
  }));
}

export async function getWorkItem(user: AuthUser, workItemId: string) {
  const { workItem, project } = await loadWorkItem(user, workItemId);
  const access = (await workItemFilter(user, project)) ?? {};
  const [visibleChildren, allChildren, doneChildren, timeLogged, dependencies, dependents] = await Promise.all([
    WorkItem.find({ parentId: workItem._id, archivedAt: null, ...access }).select("key title type status assigneeId dueDate visibility").lean(),
    WorkItem.countDocuments({ parentId: workItem._id, archivedAt: null, status: { $ne: "cancelled" } }),
    WorkItem.countDocuments({ parentId: workItem._id, archivedAt: null, status: { $in: ["done", "accepted"] } }),
    TimeLog.aggregate([{ $match: { workItemId: workItem._id, status: { $ne: "rejected" } } }, { $group: { _id: null, hours: { $sum: "$hours" } } }]),
    WorkItemDependency.find({ workItemId: workItem._id }).populate("dependsOnWorkItemId", "key title status dueDate projectId").lean(),
    WorkItemDependency.find({ dependsOnWorkItemId: workItem._id }).populate("workItemId", "key title status startDate projectId").lean(),
  ]);
  const checklistDone = workItem.checklist.filter((c) => c.done).length;
  return {
    ...sanitizeWorkItem(user, workItem),
    projectCode: project.code,
    children: visibleChildren,
    progress: {
      children: allChildren ? Math.round((doneChildren / allChildren) * 100) : null,
      checklist: workItem.checklist.length ? Math.round((checklistDone / workItem.checklist.length) * 100) : null,
    },
    timeLoggedHours: user.isExternal ? undefined : timeLogged[0]?.hours ?? 0,
    customFieldDefs: user.isExternal ? [] : await customFieldDefs(user.orgId, project.type, "work_item"),
    dependencies: user.isExternal ? [] : dependencies,
    dependents: user.isExternal ? [] : dependents,
  };
}

export async function getHistory(user: AuthUser, workItemId: string) {
  const { workItem } = await loadWorkItem(user, workItemId);
  if (user.isExternal) throw new HttpError(403, "Change history is internal");
  return WorkItemHistory.find({ workItemId: workItem._id }).populate("actorId", "name").sort({ createdAt: 1 }).lean();
}

export async function getActivity(user: AuthUser, workItemId: string) {
  const { workItem, project } = await loadWorkItem(user, workItemId);
  const canInternal = await can(user, "comment.internal.view", { project });
  const [history, comments] = await Promise.all([
    user.isExternal ? [] : WorkItemHistory.find({ workItemId: workItem._id }).populate("actorId", "name").lean(),
    Comment.find({ workItemId: workItem._id, deletedAt: null, ...(canInternal ? {} : { visibility: "shared" }) }).populate("authorId", "name").lean(),
  ]);
  return [
    ...history.map((h: any) => ({ kind: "change", at: h.createdAt, actor: h.actorId, action: h.action, changes: h.changes })),
    ...comments.map((c: any) => ({ kind: "comment", at: c.createdAt, actor: c.authorId, content: c.content, visibility: c.visibility })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

export async function setArchived(user: AuthUser, workItemId: string, archived: boolean) {
  const { workItem, project } = await loadWorkItem(user, workItemId);
  await authorize(user, "task.delete", { project, workItem });
  const ids = [workItem._id, ...(await WorkItem.find({ ancestorIds: workItem._id }).distinct("_id"))];
  await WorkItem.updateMany({ _id: { $in: ids } }, archived ? { archivedAt: new Date() } : { $unset: { archivedAt: 1 } });
  await writeHistory(user, workItem, [{ field: "archivedAt", oldValue: workItem.archivedAt ?? null, newValue: archived ? new Date() : null }]);
  await recordAudit({ user, action: archived ? "work_item.archived" : "work_item.restored", entityType: "WorkItem", entityId: workItem._id, projectId: project._id, metadata: { count: ids.length } });
  return { count: ids.length };
}

export async function duplicateWorkItem(user: AuthUser, workItemId: string) {
  const { workItem, project } = await loadWorkItem(user, workItemId);
  return createWorkItem(user, project._id.toString(), {
    title: `${workItem.title} (copy)`.slice(0, 200),
    description: workItem.description,
    type: workItem.type,
    priority: workItem.priority,
    parentId: workItem.parentId?.toString(),
    startDate: workItem.startDate,
    dueDate: workItem.dueDate,
    estimateHours: workItem.estimateHours,
    storyPoints: workItem.storyPoints,
    acceptanceCriteria: workItem.acceptanceCriteria.map((c) => c.text),
    checklist: workItem.checklist.map((c) => c.text),
    milestoneId: workItem.milestoneId?.toString(),
    labels: workItem.labels,
    visibility: workItem.visibility,
    customFields: workItem.customFields,
  });
}

export async function moveWorkItem(user: AuthUser, workItemId: string, targetProjectId: string) {
  const { workItem, project } = await loadWorkItem(user, workItemId);
  const target = await loadVisibleProject(user, targetProjectId);
  if (target._id.toString() === project._id.toString()) throw new HttpError(400, "Item is already in this project");
  if (target.type !== project.type) throw new HttpError(422, "Items can only move between projects of the same type");
  await authorize(user, "task.bulk", { project });
  await authorize(user, "task.bulk", { project: target });

  const items = [workItem, ...(await WorkItem.find({ ancestorIds: workItem._id }).sort({ depth: 1 }).lean())];
  const ids = items.map((i) => i._id);
  if (await TimeLog.exists({ workItemId: { $in: ids }, status: "approved" })) {
    throw new HttpError(422, "Items with approved time cannot be moved");
  }

  const depthShift = (target.type === "service" ? 2 : 1) - workItem.depth;
  for (const item of items) {
    const newAncestors = item.ancestorIds.filter((a) => ids.some((i) => i.toString() === a.toString()));
    await WorkItem.updateOne(
      { _id: item._id },
      {
        projectId: target._id,
        key: await nextKey(target._id),
        ancestorIds: newAncestors,
        depth: item.depth + depthShift,
        ...(target.clientId ? { clientId: target.clientId } : {}),
        $unset: { sprintId: 1, milestoneId: 1, releaseId: 1, ...(target.clientId ? {} : { clientId: 1 }), ...(item._id.toString() === workItem._id.toString() ? { parentId: 1 } : {}) },
      }
    );
  }
  await Promise.all([
    Comment.updateMany({ workItemId: { $in: ids } }, { projectId: target._id }),
    Attachment.updateMany({ workItemId: { $in: ids } }, { projectId: target._id }),
    TimeLog.updateMany({ workItemId: { $in: ids } }, { projectId: target._id }),
    WorkItemHistory.updateMany({ workItemId: { $in: ids } }, { projectId: target._id }),
  ]);
  await writeHistory(user, { ...workItem, projectId: target._id }, [{ field: "projectId", oldValue: project._id, newValue: target._id }], "moved");
  await recordAudit({ user, action: "work_item.moved", entityType: "WorkItem", entityId: workItem._id, projectId: target._id, before: { projectId: project._id }, after: { projectId: target._id } });
  return WorkItem.findById(workItem._id).lean();
}

export async function setWatching(user: AuthUser, workItemId: string, watch: boolean, watcherId?: string) {
  const { workItem, project } = await loadWorkItem(user, workItemId);
  const target = watcherId ?? user.id;
  if (target !== user.id) {
    await authorize(user, "task.update", { project, workItem });
    await assertAssignable(project, target);
  }
  await WorkItem.updateOne({ _id: workItem._id }, watch ? { $addToSet: { watcherIds: target } } : { $pull: { watcherIds: target } });
  return { watching: watch };
}

async function createsCycle(fromId: string, toId: string) {
  const visited = new Set<string>();
  const queue = [toId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === fromId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const next = await WorkItemDependency.find({ workItemId: current, type: "blocks" }).distinct("dependsOnWorkItemId");
    queue.push(...next.map((n) => n.toString()));
  }
  return false;
}

export async function addDependency(user: AuthUser, workItemId: string, data: any) {
  const { workItem, project } = await loadWorkItem(user, workItemId);
  await authorize(user, "task.update", { project, workItem });
  const { workItem: other, project: otherProject } = await loadWorkItem(user, data.dependsOnWorkItemId);
  if (other._id.toString() === workItem._id.toString()) throw new HttpError(400, "An item cannot depend on itself");
  if (data.type === "blocks" && (await createsCycle(workItemId, data.dependsOnWorkItemId))) {
    throw new HttpError(422, "This dependency would create a cycle");
  }
  const dependency = await WorkItemDependency.create({ orgId: user.orgId, workItemId: workItem._id, dependsOnWorkItemId: other._id, type: data.type, createdBy: user.id });
  await writeHistory(user, workItem, [{ field: "dependency", oldValue: null, newValue: { type: data.type, item: other.key } }]);

  const warnings = [];
  if (data.type === "blocks" && workItem.startDate && other.dueDate && workItem.startDate < other.dueDate) {
    warnings.push(`${workItem.key} starts before its blocker ${other.key} is due`);
  }
  if (otherProject._id.toString() !== project._id.toString()) warnings.push(`Cross-project dependency on ${otherProject.code}`);
  return { dependency, warnings };
}

export async function reschedule(user: AuthUser, workItemId: string, data: { startDate?: Date | null; dueDate?: Date | null; shiftDependents?: boolean }) {
  const { workItem } = await loadWorkItem(user, workItemId);
  const oldDue = workItem.dueDate ? new Date(workItem.dueDate) : null;
  await updateWorkItem(user, workItemId, { startDate: data.startDate, dueDate: data.dueDate });
  const shifted: { key: string; startDate?: Date; dueDate?: Date }[] = [];
  const delta = oldDue && data.dueDate ? new Date(data.dueDate).getTime() - oldDue.getTime() : 0;
  if (!data.shiftDependents || delta <= 0) return { shifted, skipped: [] as string[] };
  const skipped: string[] = [];
  const queue: { id: string; due: Date }[] = [{ id: workItemId, due: new Date(data.dueDate!) }];
  const seen = new Set([workItemId]);
  while (queue.length) {
    const current = queue.shift()!;
    const deps = await WorkItemDependency.find({ dependsOnWorkItemId: current.id, type: "blocks" }).select("workItemId").lean();
    for (const dep of deps) {
      const id = dep.workItemId.toString();
      if (seen.has(id)) continue;
      seen.add(id);
      const next = await WorkItem.findOne({ _id: id, archivedAt: null, status: { $nin: [...OPEN_DONE] } }).lean();
      if (!next) continue;
      const start = next.startDate ?? next.dueDate;
      if (!start || start > current.due) continue;
      const startDate = next.startDate ? new Date(next.startDate.getTime() + delta) : undefined;
      const dueDate = next.dueDate ? new Date(next.dueDate.getTime() + delta) : undefined;
      try {
        await updateWorkItem(user, id, { ...(startDate ? { startDate } : {}), ...(dueDate ? { dueDate } : {}) });
        shifted.push({ key: next.key, startDate, dueDate });
        if (dueDate) queue.push({ id, due: dueDate });
      } catch {
        skipped.push(next.key);
      }
    }
  }
  return { shifted, skipped };
}

export async function removeDependency(user: AuthUser, workItemId: string, dependencyId: string) {
  const { workItem, project } = await loadWorkItem(user, workItemId);
  await authorize(user, "task.update", { project, workItem });
  const removed = await WorkItemDependency.findOneAndDelete({ _id: dependencyId, workItemId: workItem._id });
  if (!removed) throw new HttpError(404, "Dependency not found");
  await writeHistory(user, workItem, [{ field: "dependency", oldValue: removed.dependsOnWorkItemId, newValue: null }]);
}

export async function deleteWorkItem(user: AuthUser, workItemId: string) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const { workItem, project } = await loadWorkItem(user, workItemId);
  await authorize(user, "task.delete", { project, workItem });
  const ids = [workItem._id, ...(await WorkItem.find({ ancestorIds: workItem._id }).distinct("_id"))];
  await Promise.all([
    WorkItem.deleteMany({ _id: { $in: ids } }),
    WorkItemHistory.deleteMany({ workItemId: { $in: ids } }),
    Comment.deleteMany({ workItemId: { $in: ids } }),
    TimeLog.deleteMany({ workItemId: { $in: ids } }),
    WorkItemDependency.deleteMany({ $or: [{ workItemId: { $in: ids } }, { dependsOnWorkItemId: { $in: ids } }] }),
    Attachment.deleteMany({ workItemId: { $in: ids } }),
  ]);
  await recordAudit({ user, action: "work_item.deleted", entityType: "WorkItem", entityId: workItem._id, projectId: project._id, metadata: { count: ids.length } });
  return { deleted: ids.length };
}

export async function deleteAllWorkItems(user: AuthUser, projectId: string) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "task.bulk", { project });
  await authorize(user, "task.delete", { project });
  const ids = await WorkItem.find({ projectId: project._id }).distinct("_id");
  if (ids.length === 0) return { deleted: 0 };
  await Promise.all([
    WorkItem.deleteMany({ projectId: project._id }),
    WorkItemHistory.deleteMany({ projectId: project._id }),
    Comment.deleteMany({ projectId: project._id, workItemId: { $in: ids } }),
    TimeLog.deleteMany({ projectId: project._id }),
    WorkItemDependency.deleteMany({ $or: [{ workItemId: { $in: ids } }, { dependsOnWorkItemId: { $in: ids } }] }),
    Attachment.deleteMany({ projectId: project._id, workItemId: { $exists: true } }),
  ]);
  await recordAudit({ user, action: "work_item.bulk_deleted", entityType: "Project", entityId: project._id, metadata: { count: ids.length } });
  return { deleted: ids.length };
}

export async function bulkCreate(user: AuthUser, projectId: string, data: any) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "task.bulk", { project });
  const results = [];
  for (const [index, title] of data.lines.entries()) {
    try {
      const item = await createWorkItem(user, projectId, { type: "task", ...data.defaults, title });
      results.push({ line: index + 1, status: "created", key: item.key, id: item._id });
    } catch (err: any) {
      results.push({ line: index + 1, status: "failed", error: err.message });
    }
  }
  return { created: results.filter((r) => r.status === "created").length, results };
}

export async function bulkUpdate(user: AuthUser, projectId: string, data: any) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "task.bulk", { project });
  const results = [];
  for (const id of data.ids) {
    try {
      const item = await WorkItem.findOne({ _id: id, projectId: project._id });
      if (!item) throw new HttpError(404, "Work item not found");
      await updateWorkItem(user, id, data.changes);
      results.push({ id, status: "updated" });
    } catch (err: any) {
      results.push({ id, status: "failed", error: err.message });
    }
  }
  return { updated: results.filter((r) => r.status === "updated").length, results };
}

export async function xlsxRows(base64: string) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(Buffer.from(base64, "base64") as any);
  } catch {
    throw new HttpError(400, "Could not read the spreadsheet");
  }
  const sheet = workbook.worksheets.find((s) => s.name !== "Instructions" && s.rowCount > 1) ?? workbook.worksheets[0];
  if (!sheet) return [];
  const strip = (s: string) => s.replace(/[ ​‌‍﻿]/g, "").trim();
  const cell = (value: any): string => {
    if (value === null || value === undefined) return "";
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    if (typeof value === "object") return strip(String(value.text ?? value.result ?? value.richText?.map((r: any) => r.text).join("") ?? ""));
    return strip(String(value));
  };
  const headers: string[] = [];
  sheet.getRow(1).eachCell({ includeEmpty: true }, (c, col) => (headers[col] = cell(c.value)));
  const rows: Record<string, string>[] = [];
  sheet.eachRow((row, index) => {
    if (index === 1) return;
    const record: Record<string, string> = {};
    headers.forEach((h, col) => h && (record[h] = cell(row.getCell(col).value).trim()));
    if (Object.values(record).some((v) => v)) rows.push(record);
  });
  return rows;
}

function normalizeDate(raw: string): string {
  const s = raw.trim();
  const ddmm = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (ddmm) return `${ddmm[3]!}-${ddmm[2]!.padStart(2, "0")}-${ddmm[1]!.padStart(2, "0")}`;
  const yyyySlash = s.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (yyyySlash) return `${yyyySlash[1]!}-${yyyySlash[2]!.padStart(2, "0")}-${yyyySlash[3]!.padStart(2, "0")}`;
  return s;
}

export async function importCsv(user: AuthUser, projectId: string, csv: string | undefined, dryRun: boolean, xlsx?: string) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "task.bulk", { project });
  const rawRows = xlsx ? await xlsxRows(xlsx) : (parse(csv ?? "", { columns: true, skip_empty_lines: true, trim: true, bom: true }) as Record<string, string>[]);
  const rows = rawRows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.toLowerCase().replace(/[^a-z0-9]/g, ""), v])));
  if (rows.length > 1000) throw new HttpError(400, "At most 1000 rows per import");

  const users = await User.find({ orgId: user.orgId, status: "active" }).select("email").lean();
  const results = [];
  const createdByKey = new Map<string, string>();

  for (const [index, row] of rows.entries()) {
    const errors: string[] = [];
    const r = row as Record<string, string>;
    const type = (r.type || "task").toLowerCase();
    if (r.priority) r.priority = r.priority.toLowerCase();
    const allowed = ALLOWED_PARENTS[project.type]![type];
    if (!r.title) errors.push("title is required");
    if (r.title && r.title.length > 200) errors.push("title must be at most 200 characters");
    if (!allowed) errors.push(`type ${type} is not valid for ${project.type} projects`);
    if (r.priority && !["critical", "high", "medium", "low"].includes(r.priority)) errors.push("invalid priority");
    const assigneeEmail = r.assigneeemail || r.assigneEmail || r.assigneeEmail || "";
    const assignee = assigneeEmail ? users.find((u) => u.email === assigneeEmail.toLowerCase()) : undefined;
    if (assigneeEmail && !assignee) errors.push(`unknown assignee ${assigneeEmail}`);
    const dueDate = r.duedate || r.dueDate || "";
    const startDate = r.startdate || r.startDate || "";
    const normalDue = dueDate ? normalizeDate(dueDate) : "";
    const normalStart = startDate ? normalizeDate(startDate) : "";
    if (normalDue && isNaN(Date.parse(normalDue))) errors.push("invalid dueDate (use YYYY-MM-DD or DD/MM/YYYY)");
    if (normalStart && isNaN(Date.parse(normalStart))) errors.push("invalid startDate (use YYYY-MM-DD or DD/MM/YYYY)");
    if (project.type === "service" && !normalDue) errors.push("dueDate is required for all work items");
    const estimateHours = r.estimatehours || r.estimateHours || "";
    const storyPoints = r.storypoints || r.storyPoints || "";
    if (estimateHours && isNaN(Number(estimateHours))) errors.push("estimateHours must be a number");
    if (storyPoints && isNaN(Number(storyPoints))) errors.push("storyPoints must be a number");
    const parentKey = r.parentkey || r.parentKey || "";
    if (parentKey && !createdByKey.has(parentKey) && !(await WorkItem.exists({ projectId: project._id, key: parentKey }))) {
      errors.push(`unknown parentKey ${parentKey}`);
    }

    if (errors.length > 0 || dryRun) {
      results.push({ row: index + 2, status: errors.length ? "invalid" : "valid", errors });
      continue;
    }
    try {
      const parentId = parentKey ? createdByKey.get(parentKey) ?? (await WorkItem.findOne({ projectId: project._id, key: parentKey }).lean())?._id.toString() : undefined;
      const item = await createWorkItem(
        user,
        projectId,
        {
          title: r.title,
          type,
          description: r.description || undefined,
          priority: r.priority || undefined,
          assigneeId: assignee?._id.toString(),
          parentId,
          dueDate: normalDue ? new Date(normalDue) : undefined,
          startDate: normalStart ? new Date(normalStart) : undefined,
          estimateHours: estimateHours ? Number(estimateHours) : undefined,
          storyPoints: storyPoints ? Number(storyPoints) : undefined,
          visibility: r.visibility === "shared" ? "shared" : "internal",
        },
        true
      );
      if (r.key) createdByKey.set(r.key, item._id.toString());
      results.push({ row: index + 2, status: "created", key: item.key, errors: [] });
    } catch (err: any) {
      results.push({ row: index + 2, status: "failed", errors: [err.message] });
    }
  }
  return {
    dryRun,
    total: rows.length,
    valid: results.filter((r) => r.status === "valid" || r.status === "created").length,
    invalid: results.filter((r) => r.status === "invalid" || r.status === "failed").length,
    results,
  };
}

export async function convertClientRequest(user: AuthUser, workItemId: string, data: any) {
  const { workItem, project } = await loadWorkItem(user, workItemId);
  if (workItem.type !== "client_request") throw new HttpError(422, "Only client requests can be converted");
  if (workItem.convertedToId) throw new HttpError(409, "This request has already been converted");

  let convertedTo: any;
  if (data.to === "task") {
    convertedTo = await createWorkItem(user, project._id.toString(), {
      title: workItem.title,
      description: workItem.description,
      type: "task",
      priority: workItem.priority,
      dueDate: data.dueDate ?? workItem.dueDate,
      parentId: data.parentId,
      milestoneId: data.milestoneId,
      visibility: "shared",
    });
  } else {
    const { createChangeRequest } = await import("../change-requests/change-request.service.js");
    convertedTo = await createChangeRequest(user, project._id.toString(), {
      title: workItem.title,
      description: workItem.description,
      sourceRequestId: workItem._id.toString(),
    });
  }

  await WorkItem.updateOne({ _id: workItem._id }, { status: "done", convertedToId: convertedTo._id, completedAt: new Date() });
  await writeHistory(user, workItem, [{ field: "status", oldValue: workItem.status, newValue: "done" }], `converted_to_${data.to}`);
  return { convertedTo: data.to, id: convertedTo._id };
}

export async function overdueItems(user: AuthUser, projectId?: string) {
  const projects = projectId ? [await loadVisibleProject(user, projectId)] : await visibleProjects(user);
  const results = [];
  for (const project of projects) {
    const access = await workItemFilter(user, project);
    if (access === null) continue;
    const items = await WorkItem.find({ projectId: project._id, archivedAt: null, dueDate: { $lt: new Date() }, status: OPEN, ...access })
      .populate("assigneeId", "name email")
      .sort({ dueDate: 1 })
      .lean();
    results.push(...items.map((i) => ({ ...sanitizeWorkItem(user, i), projectCode: project.code })));
  }
  return results;
}
