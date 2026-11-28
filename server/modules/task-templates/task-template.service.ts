import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { authorize, loadVisibleProject } from "../roles/authorization.service.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { ALLOWED_PARENTS, createWorkItem, loadWorkItem } from "../work-items/work-item.service.js";
import { TaskTemplate } from "./task-template.model.js";

const DAY = 24 * 60 * 60 * 1000;

export async function listTaskTemplates(user: AuthUser, query: { projectType?: string }) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const filter: Record<string, any> = { orgId: user.orgId };
  if (query.projectType) filter.projectType = { $in: [query.projectType, "both"] };
  return TaskTemplate.find(filter).populate("createdBy", "name").sort({ name: 1 }).lean();
}

export async function createTaskTemplate(user: AuthUser, data: any) {
  await authorize(user, "template.manage");
  if (await TaskTemplate.exists({ orgId: user.orgId, name: data.name })) throw new HttpError(409, "A task template with this name already exists");
  const template = await TaskTemplate.create({ ...data, orgId: user.orgId, createdBy: user.id });
  await recordAudit({ user, action: "task_template.created", entityType: "TaskTemplate", entityId: template._id });
  return template;
}

export async function updateTaskTemplate(user: AuthUser, id: string, data: any) {
  await authorize(user, "template.manage");
  const template = await TaskTemplate.findOne({ _id: id, orgId: user.orgId });
  if (!template) throw new HttpError(404, "Template not found");
  if (data.name && data.name !== template.name && (await TaskTemplate.exists({ orgId: user.orgId, name: data.name }))) throw new HttpError(409, "A task template with this name already exists");
  for (const field of ["name", "description", "projectType", "items"]) if (data[field] !== undefined) template.set(field, data[field]);
  await template.save();
  await recordAudit({ user, action: "task_template.updated", entityType: "TaskTemplate", entityId: template._id });
  return template;
}

export async function deleteTaskTemplate(user: AuthUser, id: string) {
  await authorize(user, "template.manage");
  const template = await TaskTemplate.findOneAndDelete({ _id: id, orgId: user.orgId });
  if (!template) throw new HttpError(404, "Template not found");
  await recordAudit({ user, action: "task_template.deleted", entityType: "TaskTemplate", entityId: template._id });
}

export async function templateFromItems(user: AuthUser, data: { name: string; description?: string; ids: string[] }) {
  await authorize(user, "template.manage");
  const picked = [];
  let base: number | null = null;
  for (const id of data.ids) {
    const { workItem, project } = await loadWorkItem(user, id);
    const children = await WorkItem.find({ parentId: workItem._id, archivedAt: null }).select("title").lean();
    const due = workItem.dueDate ? new Date(workItem.dueDate).getTime() : null;
    if (due !== null) base = base === null ? due : Math.min(base, due);
    picked.push({ workItem, project, children, due });
  }
  const types = new Set(picked.map((i) => i.project.type));
  return createTaskTemplate(user, {
    name: data.name,
    description: data.description,
    projectType: types.size === 1 ? [...types][0] : "both",
    items: picked.map(({ workItem, children, due }) => ({
      title: workItem.title,
      type: workItem.type,
      description: workItem.description,
      priority: workItem.priority ?? "medium",
      estimateHours: workItem.estimateHours,
      offsetDays: due !== null && base !== null ? Math.round((due - base) / DAY) : 0,
      checklist: (workItem.checklist ?? []).map((c: any) => c.text),
      subtasks: children.map((c) => c.title),
      visibility: workItem.visibility,
    })),
  });
}

export async function applyTaskTemplate(user: AuthUser, projectId: string, templateId: string, data: { startDate?: Date; assigneeId?: string; parentId?: string }) {
  const project = await loadVisibleProject(user, projectId);
  const template = await TaskTemplate.findOne({ _id: templateId, orgId: user.orgId }).lean();
  if (!template) throw new HttpError(404, "Template not found");
  if (template.projectType !== "both" && template.projectType !== project.type) throw new HttpError(422, `This template is for ${template.projectType} projects`);
  const start = data.startDate ? new Date(data.startDate).getTime() : Date.now();
  const parentType = data.parentId ? (await loadWorkItem(user, data.parentId)).workItem.type : null;
  const allowed = ALLOWED_PARENTS[project.type]!;
  const created: string[] = [];
  for (const item of template.items) {
    let type = item.type && allowed[item.type] ? item.type : "task";
    if (!allowed[type]!.includes(parentType)) type = "task";
    const parent = await createWorkItem(user, project._id.toString(), {
      title: item.title,
      type,
      description: item.description,
      priority: item.priority,
      estimateHours: item.estimateHours,
      checklist: item.checklist,
      visibility: item.visibility,
      assigneeId: data.assigneeId,
      parentId: data.parentId,
      dueDate: new Date(start + (item.offsetDays ?? 0) * DAY),
    });
    created.push(parent.key);
    for (const sub of item.subtasks ?? []) {
      const child = await createWorkItem(user, project._id.toString(), { title: sub, type: "subtask", parentId: parent._id.toString(), assigneeId: data.assigneeId, dueDate: parent.dueDate ?? undefined, visibility: item.visibility }, true).catch(() => null);
      if (child) created.push(child.key);
    }
  }
  await TaskTemplate.updateOne({ _id: template._id }, { $inc: { usageCount: 1 } });
  await recordAudit({ user, action: "task_template.applied", entityType: "TaskTemplate", entityId: template._id, projectId: project._id, metadata: { created: created.length } });
  return { created };
}
