import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { Attachment } from "../attachments/attachment.model.js";
import { recordAudit } from "../audit/audit.service.js";
import { Comment } from "../comments/comment.model.js";
import { Project } from "../projects/project.model.js";
import { can, loadVisibleProject, visibleProjects } from "../roles/authorization.service.js";
import { User } from "../users/user.model.js";
import { WorkItem } from "../work-items/work-item.model.js";

const DAY = 24 * 60 * 60 * 1000;

export async function listTrash(user: AuthUser, query: { projectId?: string; days?: number }) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const since = new Date(Date.now() - Math.min(365, query.days ?? 90) * DAY);
  const projects = query.projectId ? [await loadVisibleProject(user, query.projectId)] : await visibleProjects(user, {});
  const code = new Map(projects.map((p) => [p._id.toString(), p.code]));
  const canTask = new Set<string>();
  const canComment = new Set<string>();
  const canFile = new Set<string>();
  for (const project of projects) {
    const id = project._id.toString();
    if (await can(user, "task.delete", { project })) canTask.add(id);
    if (await can(user, "comment.delete.any", { project })) canComment.add(id);
    if (await can(user, "file.delete.any", { project })) canFile.add(id);
  }
  const ids = projects.map((p) => p._id);

  const [items, comments, files, archivedProjects] = await Promise.all([
    WorkItem.find({ projectId: { $in: [...canTask] }, archivedAt: { $gte: since } }).select("key title type projectId archivedAt parentId").sort({ archivedAt: -1 }).limit(300).lean(),
    Comment.find({ projectId: { $in: ids }, deletedAt: { $gte: since }, $or: [{ authorId: user.id }, { projectId: { $in: [...canComment] } }] }).select("content projectId workItemId authorId deletedAt deletedBy").sort({ deletedAt: -1 }).limit(200).lean(),
    Attachment.find({ projectId: { $in: ids }, deletedAt: { $gte: since }, $or: [{ uploadedBy: user.id }, { projectId: { $in: [...canFile] } }] }).select("fileName size version projectId workItemId uploadedBy deletedAt deletedBy").sort({ deletedAt: -1 }).limit(200).lean(),
    (await can(user, "project.settings.manage")) || query.projectId ? Project.find({ _id: { $in: ids }, status: "archived" }).select("code name updatedAt").lean() : Promise.resolve([]),
  ]);

  const archivedIds = new Set(items.map((i) => i._id.toString()));
  const topItems = items.filter((i) => !i.parentId || !archivedIds.has(i.parentId.toString()));
  const keys = new Map((await WorkItem.find({ _id: { $in: [...comments, ...files].map((x: any) => x.workItemId).filter(Boolean) } }).select("key").lean()).map((w) => [w._id.toString(), w.key]));
  const people = new Map((await User.find({ _id: { $in: [...comments.flatMap((c: any) => [c.authorId, c.deletedBy]), ...files.flatMap((f: any) => [f.uploadedBy, f.deletedBy])].filter(Boolean) } }).select("name").lean()).map((u) => [u._id.toString(), u.name]));
  const name = (id: any) => (id ? people.get(id.toString()) : undefined);

  return {
    workItems: topItems.map((i) => ({ _id: i._id, key: i.key, title: i.title, type: i.type, project: code.get(i.projectId.toString()), at: i.archivedAt, children: items.filter((c) => c.parentId?.toString() === i._id.toString()).length })),
    comments: comments.map((c: any) => ({ _id: c._id, text: c.content.slice(0, 160), project: code.get(c.projectId.toString()), workItem: keys.get(c.workItemId?.toString()), workItemId: c.workItemId, author: name(c.authorId), deletedBy: name(c.deletedBy), at: c.deletedAt })),
    files: files.map((f: any) => ({ _id: f._id, fileName: f.fileName, size: f.size, version: f.version, project: code.get(f.projectId.toString()), workItem: keys.get(f.workItemId?.toString()), uploadedBy: name(f.uploadedBy), deletedBy: name(f.deletedBy), at: f.deletedAt })),
    projects: archivedProjects.map((p: any) => ({ _id: p._id, code: p.code, name: p.name, at: p.updatedAt })),
  };
}

export async function restoreComment(user: AuthUser, commentId: string) {
  const comment = await Comment.findOne({ _id: commentId, orgId: user.orgId, deletedAt: { $ne: null } });
  if (!comment) throw new HttpError(404, "Deleted comment not found");
  const project = await loadVisibleProject(user, comment.projectId.toString());
  if (comment.authorId.toString() !== user.id && !(await can(user, "comment.delete.any", { project }))) throw new HttpError(403, "Not allowed");
  comment.set("deletedAt", undefined);
  comment.set("deletedBy", undefined);
  await comment.save();
  await recordAudit({ user, action: "comment.restored", entityType: "Comment", entityId: comment._id, projectId: project._id });
  return { restored: true };
}

export async function restoreAttachment(user: AuthUser, attachmentId: string) {
  const file = await Attachment.findOne({ _id: attachmentId, orgId: user.orgId, deletedAt: { $ne: null } });
  if (!file) throw new HttpError(404, "Deleted file not found");
  const project = await loadVisibleProject(user, file.projectId.toString());
  if (file.uploadedBy.toString() !== user.id && !(await can(user, "file.delete.any", { project }))) throw new HttpError(403, "Not allowed");
  const newer = file.versionGroupId ? await Attachment.exists({ versionGroupId: file.versionGroupId, deletedAt: null, version: { $gt: file.version } }) : null;
  if (!newer && file.versionGroupId) await Attachment.updateMany({ versionGroupId: file.versionGroupId, _id: { $ne: file._id } }, { isLatest: false });
  file.set("deletedAt", undefined);
  file.set("deletedBy", undefined);
  file.isLatest = !newer;
  await file.save();
  await recordAudit({ user, action: "file.restored", entityType: "Attachment", entityId: file._id, projectId: project._id });
  return { restored: true };
}
