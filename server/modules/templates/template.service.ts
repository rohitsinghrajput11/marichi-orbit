import mongoose from "mongoose";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { Milestone } from "../milestones/milestone.model.js";
import { Project } from "../projects/project.model.js";
import { authorize, can } from "../roles/authorization.service.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { ProjectTemplate } from "./project-template.model.js";

const DAY = 24 * 60 * 60 * 1000;

export const DEFAULT_TEMPLATES = [
  {
    name: "Mobile app release",
    projectType: "product",
    description: "Epic and story skeleton for a mobile release",
    milestones: [],
    workItems: [
      { key: "e1", type: "epic", title: "Release scope" },
      { key: "s1", parentKey: "e1", type: "user_story", title: "Onboarding flow", storyPoints: 5, acceptanceCriteria: ["User can sign up", "User can log in"] },
      { key: "s2", parentKey: "e1", type: "user_story", title: "Push notifications", storyPoints: 3, acceptanceCriteria: ["User receives notifications"] },
      { key: "t1", type: "task", title: "Release checklist" },
    ],
  },
  {
    name: "Website implementation - fixed price",
    projectType: "service",
    description: "Discovery, build and launch phases with deliverables",
    milestones: [
      { key: "m1", name: "Discovery", kind: "phase", offsetDays: 14 },
      { key: "m2", name: "Build", kind: "phase", offsetDays: 60 },
      { key: "m3", name: "Launch", kind: "milestone", offsetDays: 75 },
    ],
    workItems: [
      { key: "d1", milestoneKey: "m1", type: "deliverable", title: "Requirements document", estimateHours: 24, acceptanceCriteria: ["Signed off by client"] },
      { key: "d2", milestoneKey: "m2", type: "deliverable", title: "Website build", estimateHours: 200, acceptanceCriteria: ["All pages implemented"] },
      { key: "t1", parentKey: "d2", milestoneKey: "m2", type: "task", title: "Set up hosting", estimateHours: 8 },
      { key: "d3", milestoneKey: "m3", type: "deliverable", title: "Go-live", estimateHours: 16, acceptanceCriteria: ["Site live on production domain"] },
    ],
  },
];

export async function createDefaultTemplates(orgId: any, userId?: any) {
  for (const template of DEFAULT_TEMPLATES) {
    await ProjectTemplate.updateOne({ orgId, name: template.name }, { $setOnInsert: { ...template, orgId, createdBy: userId } }, { upsert: true });
  }
}

export async function listTemplates(user: AuthUser, query: any) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const filter: Record<string, any> = { orgId: user.orgId, status: query.status ?? "active" };
  if (query.projectType) filter.projectType = query.projectType;
  return ProjectTemplate.find(filter).sort({ name: 1 }).lean();
}

export async function getTemplate(user: AuthUser, templateId: string) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const template = await ProjectTemplate.findOne({ _id: templateId, orgId: user.orgId }).lean();
  if (!template) throw new HttpError(404, "Template not found");
  return template;
}

function validateStructure(data: any) {
  const keys = new Set((data.workItems ?? []).map((w: any) => w.key));
  const milestoneKeys = new Set((data.milestones ?? []).map((m: any) => m.key));
  for (const item of data.workItems ?? []) {
    if (item.parentKey && !keys.has(item.parentKey)) throw new HttpError(400, `Unknown parentKey ${item.parentKey}`);
    if (item.milestoneKey && !milestoneKeys.has(item.milestoneKey)) throw new HttpError(400, `Unknown milestoneKey ${item.milestoneKey}`);
  }
}

export async function createTemplate(user: AuthUser, data: any) {
  await authorize(user, "template.manage");
  validateStructure(data);
  const template = await ProjectTemplate.create({ ...data, orgId: user.orgId, createdBy: user.id });
  await recordAudit({ user, action: "template.created", entityType: "ProjectTemplate", entityId: template._id });
  return template;
}

export async function updateTemplate(user: AuthUser, templateId: string, data: any) {
  await authorize(user, "template.manage");
  const template = await ProjectTemplate.findOne({ _id: templateId, orgId: user.orgId });
  if (!template) throw new HttpError(404, "Template not found");
  validateStructure({ milestones: data.milestones ?? template.milestones, workItems: data.workItems ?? template.workItems });
  for (const field of ["name", "description", "milestones", "workItems", "customFields", "wipLimits", "status"]) {
    if (data[field] !== undefined) template.set(field, data[field]);
  }
  await template.save();
  await recordAudit({ user, action: "template.updated", entityType: "ProjectTemplate", entityId: template._id });
  return template;
}

export async function saveProjectAsTemplate(user: AuthUser, projectId: string, name: string) {
  await authorize(user, "template.manage");
  const project = await Project.findOne({ _id: projectId, orgId: user.orgId }).lean();
  if (!project || !(await can(user, "project.view", { project }))) throw new HttpError(404, "Project not found");
  const start = project.startDate?.getTime() ?? Date.now();
  const milestones = await Milestone.find({ projectId }).lean();
  const items = await WorkItem.find({ projectId, archivedAt: null, type: { $ne: "client_request" } }).sort({ depth: 1 }).lean();
  return createTemplate(user, {
    name,
    projectType: project.type,
    milestones: milestones.map((m) => ({
      key: m._id.toString(),
      name: m.name,
      kind: m.kind,
      offsetDays: m.dueDate ? Math.max(0, Math.round((m.dueDate.getTime() - start) / DAY)) : 0,
    })),
    workItems: items.map((i) => ({
      key: i._id.toString(),
      parentKey: i.parentId?.toString(),
      milestoneKey: i.milestoneId?.toString(),
      type: i.type,
      title: i.title,
      description: i.description,
      estimateHours: i.estimateHours,
      storyPoints: i.storyPoints,
      acceptanceCriteria: i.acceptanceCriteria.map((c) => c.text),
      checklist: i.checklist.map((c) => c.text),
      priority: i.priority,
      labels: i.labels,
      visibility: i.visibility,
      customFields: i.customFields,
    })),
    wipLimits: (project as any).wipLimits ?? undefined,
  });
}

export async function applyTemplate(user: AuthUser, project: any, templateId: string) {
  const template: any = await ProjectTemplate.findOne({ _id: templateId, orgId: user.orgId, status: "active" }).lean();
  if (!template) throw new HttpError(404, "Template not found");
  if (template.projectType !== project.type) throw new HttpError(422, "Template type does not match project type");

  const start = project.startDate ? new Date(project.startDate).getTime() : Date.now();
  const milestoneIds = new Map<string, any>();
  for (const m of template.milestones) {
    const created = await Milestone.create({
      orgId: project.orgId,
      projectId: project._id,
      name: m.name,
      kind: m.kind ?? "milestone",
      dueDate: new Date(start + (m.offsetDays ?? 0) * DAY),
    });
    milestoneIds.set(m.key!, created._id);
  }

  const itemIds = new Map<string, { id: any; ancestors: any[]; depth: number }>();
  let sequence = project.taskSequence ?? 0;
  const pending = [...template.workItems];
  while (pending.length > 0) {
    const index = pending.findIndex((w: any) => !w.parentKey || itemIds.has(w.parentKey));
    if (index === -1) throw new HttpError(400, "Template has circular parents");
    const w: any = pending.splice(index, 1)[0];
    const parent = w.parentKey ? itemIds.get(w.parentKey) : undefined;
    sequence += 1;
    const id = new mongoose.Types.ObjectId();
    await WorkItem.create({
      _id: id,
      key: `${project.code}-${sequence}`,
      orgId: project.orgId,
      projectId: project._id,
      type: w.type,
      title: w.title,
      description: w.description,
      status: "backlog",
      parentId: parent?.id,
      ancestorIds: parent ? [...parent.ancestors, parent.id] : [],
      depth: parent ? parent.depth + 1 : 1,
      milestoneId: w.milestoneKey ? milestoneIds.get(w.milestoneKey) : undefined,
      estimateHours: w.estimateHours,
      storyPoints: w.storyPoints,
      acceptanceCriteria: (w.acceptanceCriteria ?? []).map((text: string) => ({ text })),
      checklist: (w.checklist ?? []).map((text: string) => ({ text })),
      priority: w.priority ?? "medium",
      labels: w.labels ?? [],
      visibility: w.visibility ?? "internal",
      customFields: w.customFields ?? {},
      billable: project.type === "service" ? ["time_and_material", "retainer"].includes(project.serviceDetails?.billingModel) : undefined,
      reporterId: user.id,
      createdBy: user.id,
    });
    itemIds.set(w.key!, { id, ancestors: parent ? [...parent.ancestors, parent.id] : [], depth: parent ? parent.depth + 1 : 1 });
  }

  const update: Record<string, any> = { taskSequence: sequence, templateId: template._id };
  if (sequence > 0) update.typeLockedAt = new Date();
  for (const field of template.customFields ?? []) update[`customFields.${field.key}`] = field.value;
  for (const [status, limit] of Object.entries(template.wipLimits ?? {})) update[`wipLimits.${status}`] = limit;
  await Project.updateOne({ _id: project._id }, update);
}
