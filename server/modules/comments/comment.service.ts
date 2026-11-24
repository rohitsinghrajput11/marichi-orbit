import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { notify } from "../notifications/notification.service.js";
import { authorize, can } from "../roles/authorization.service.js";
import { User } from "../users/user.model.js";
import { loadWorkItem } from "../work-items/work-item.service.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { Comment } from "./comment.model.js";

async function viewersAmong(userIds: any[], project: any, workItem: any, visibility: string) {
  const users = await User.find({ _id: { $in: userIds }, status: "active" }).lean();
  const allowed = [];
  for (const u of users) {
    const authUser: AuthUser = {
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
    const canSeeItem = await can(authUser, "task.view", { project, workItem });
    const canSeeComment = visibility === "shared" || (await can(authUser, "comment.internal.view", { project }));
    if (canSeeItem && canSeeComment) allowed.push(u._id.toString());
  }
  return allowed;
}

export async function listComments(user: AuthUser, workItemId: string) {
  const { workItem, project } = await loadWorkItem(user, workItemId);
  const filter: Record<string, any> = { workItemId: workItem._id, deletedAt: null };
  if (!(await can(user, "comment.internal.view", { project }))) filter.visibility = "shared";
  return Comment.find(filter).populate("authorId", "name").populate("mentionIds", "name").sort({ createdAt: 1 }).lean();
}

export async function createComment(user: AuthUser, workItemId: string, data: any) {
  const { workItem, project } = await loadWorkItem(user, workItemId);
  await authorize(user, "comment.create", { project, workItem });

  let visibility = data.visibility ?? "internal";
  if (user.isExternal) visibility = "shared";
  else if (visibility === "shared") await authorize(user, "task.share", { project });

  const mentionIds = data.mentionIds?.length ? await viewersAmong(data.mentionIds, project, workItem, visibility) : [];
  if (mentionIds.length !== (data.mentionIds?.length ?? 0)) throw new HttpError(400, "Some mentioned users cannot see this comment");

  const comment = await Comment.create({
    content: data.content,
    orgId: user.orgId,
    projectId: project._id,
    workItemId: workItem._id,
    authorId: user.id,
    visibility,
    mentionIds,
  });

  await WorkItem.updateOne({ _id: workItem._id }, { $addToSet: { watcherIds: user.id } });
  const snippet = `${user.name}: ${data.content.length > 600 ? `${data.content.slice(0, 600)}…` : data.content}`;
  await notify({ userIds: mentionIds, orgId: user.orgId, type: "mentioned", title: `${user.name} mentioned you on ${workItem.key}: ${workItem.title}`, message: snippet, entityType: "WorkItem", entityId: workItem._id, projectId: project._id, skipUserId: user.id });
  const watchers = await viewersAmong(workItem.watcherIds.filter((w) => !mentionIds.includes(w.toString())), project, workItem, visibility);
  await notify({ userIds: watchers, orgId: user.orgId, type: "comment_added", title: `New comment on ${workItem.key}: ${workItem.title}`, message: snippet, entityType: "WorkItem", entityId: workItem._id, projectId: project._id, skipUserId: user.id });
  return comment;
}

async function loadComment(user: AuthUser, commentId: string) {
  const comment = await Comment.findOne({ _id: commentId, orgId: user.orgId, deletedAt: null });
  if (!comment) throw new HttpError(404, "Comment not found");
  const { workItem, project } = await loadWorkItem(user, comment.workItemId.toString());
  if (comment.visibility === "internal" && !(await can(user, "comment.internal.view", { project }))) throw new HttpError(404, "Comment not found");
  return { comment, workItem, project };
}

export async function updateComment(user: AuthUser, commentId: string, content: string) {
  const { comment } = await loadComment(user, commentId);
  if (comment.authorId.toString() !== user.id) throw new HttpError(403, "You can only edit your own comments");
  comment.content = content;
  comment.editedAt = new Date();
  await comment.save();
  return comment;
}

export async function deleteComment(user: AuthUser, commentId: string) {
  const { comment, project } = await loadComment(user, commentId);
  if (comment.authorId.toString() !== user.id) await authorize(user, "comment.delete.any", { project });
  comment.deletedAt = new Date();
  comment.set("deletedBy", user.id);
  await comment.save();
}

export async function toggleReaction(user: AuthUser, commentId: string, emoji: string) {
  const { comment } = await loadComment(user, commentId);
  const reaction = comment.reactions.find((r) => r.emoji === emoji);
  if (!reaction) {
    comment.reactions.push({ emoji, userIds: [user.id as any] });
  } else if (reaction.userIds.some((u) => u.toString() === user.id)) {
    reaction.userIds = reaction.userIds.filter((u) => u.toString() !== user.id);
  } else {
    reaction.userIds.push(user.id as any);
  }
  comment.reactions = comment.reactions.filter((r) => r.userIds.length > 0) as any;
  await comment.save();
  return comment;
}
