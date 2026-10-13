import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { authorize, loadVisibleProject } from "../roles/authorization.service.js";
import { Risk } from "./risk.model.js";

const LEVEL: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 };

const withScore = (risk: any) => ({ ...risk, score: (LEVEL[risk.probability] ?? 0) * (LEVEL[risk.severity] ?? 0) });

async function projectFor(user: AuthUser, projectId: string) {
  if (user.isExternal) throw new HttpError(404, "Project not found");
  return loadVisibleProject(user, projectId);
}

export async function listRisks(user: AuthUser, projectId: string, query: any) {
  const project = await projectFor(user, projectId);
  const filter: Record<string, any> = { projectId: project._id };
  if (query.status) filter.status = query.status;
  const risks = await Risk.find(filter).populate("ownerId", "name").lean();
  return risks.map(withScore).sort((a, b) => b.score - a.score);
}

export async function createRisk(user: AuthUser, projectId: string, data: any) {
  const project = await projectFor(user, projectId);
  await authorize(user, "risk.manage", { project, subjectUserId: data.ownerId });
  const risk = await Risk.create({ ...data, orgId: user.orgId, projectId: project._id, createdBy: user.id });
  await recordAudit({ user, action: "risk.created", entityType: "Risk", entityId: risk._id, projectId: project._id });
  return withScore(risk.toObject());
}

async function loadRisk(user: AuthUser, riskId: string) {
  const risk = await Risk.findOne({ _id: riskId, orgId: user.orgId });
  if (!risk) throw new HttpError(404, "Risk not found");
  const project = await projectFor(user, risk.projectId.toString());
  return { risk, project };
}

export async function updateRisk(user: AuthUser, riskId: string, data: any) {
  const { risk, project } = await loadRisk(user, riskId);
  await authorize(user, "risk.manage", { project, subjectUserId: risk.ownerId?.toString() });
  const before = risk.toObject();
  for (const field of ["title", "description", "severity", "probability", "status", "mitigation", "ownerId", "dueDate"]) {
    if (data[field] !== undefined) risk.set(field, data[field]);
  }
  await risk.save();
  await recordAudit({ user, action: "risk.updated", entityType: "Risk", entityId: risk._id, projectId: project._id, before, after: risk.toObject() });
  return withScore(risk.toObject());
}

export async function deleteRisk(user: AuthUser, riskId: string) {
  const { risk, project } = await loadRisk(user, riskId);
  await authorize(user, "risk.manage", { project, subjectUserId: risk.ownerId?.toString() });
  await risk.deleteOne();
  await recordAudit({ user, action: "risk.deleted", entityType: "Risk", entityId: risk._id, projectId: project._id, before: risk.toObject() });
}
