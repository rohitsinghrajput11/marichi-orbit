import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { authorize, loadVisibleProject } from "../roles/authorization.service.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { Release } from "./release.model.js";

async function loadRelease(user: AuthUser, releaseId: string) {
  const release = await Release.findOne({ _id: releaseId, orgId: user.orgId });
  if (!release) throw new HttpError(404, "Release not found");
  const project = await loadVisibleProject(user, release.projectId.toString());
  return { release, project };
}

export async function listReleases(user: AuthUser, projectId: string) {
  const project = await loadVisibleProject(user, projectId);
  if (project.type !== "product") throw new HttpError(422, "Releases are only available on product projects");
  return Release.find({ projectId: project._id }).sort({ releaseDate: 1 }).lean();
}

export async function createRelease(user: AuthUser, projectId: string, data: any) {
  const project = await loadVisibleProject(user, projectId);
  await authorize(user, "release.manage", { project });
  const release = await Release.create({ ...data, orgId: user.orgId, projectId: project._id });
  await recordAudit({ user, action: "release.created", entityType: "Release", entityId: release._id, projectId: project._id });
  return release;
}

export async function updateRelease(user: AuthUser, releaseId: string, data: any) {
  const { release, project } = await loadRelease(user, releaseId);
  await authorize(user, "release.manage", { project });
  if (release.status === "released") throw new HttpError(422, "Released versions cannot be edited");
  for (const field of ["name", "version", "description", "releaseDate", "status"]) {
    if (data[field] !== undefined) release.set(field, data[field]);
  }
  await release.save();
  return release;
}

export async function getReadiness(user: AuthUser, releaseId: string) {
  const { release } = await loadRelease(user, releaseId);
  const items = await WorkItem.find({ releaseId: release._id, archivedAt: null, status: { $ne: "cancelled" } })
    .select("key title type status severity storyPoints")
    .lean();
  const done = items.filter((i) => i.status === "done");
  const openBugs = items.filter((i) => i.type === "bug" && i.status !== "done");
  const blocked = items.filter((i) => i.status === "blocked");
  const totalPoints = items.reduce((s, i) => s + (i.storyPoints ?? 0), 0);
  const donePoints = done.reduce((s, i) => s + (i.storyPoints ?? 0), 0);
  const criticalBugs = openBugs.filter((b) => b.severity === "critical").length;
  return {
    release,
    totalItems: items.length,
    doneItems: done.length,
    percentComplete: items.length ? Math.round((done.length / items.length) * 100) : 0,
    totalPoints,
    donePoints,
    openBugs: {
      total: openBugs.length,
      critical: criticalBugs,
      major: openBugs.filter((b) => b.severity === "major").length,
    },
    blocked: blocked.map((b) => ({ key: b.key, title: b.title })),
    ready: items.length > 0 && done.length === items.length && criticalBugs === 0,
  };
}

export async function approveRelease(user: AuthUser, releaseId: string) {
  const { release, project } = await loadRelease(user, releaseId);
  await authorize(user, "release.manage", { project });
  if (!["planned", "in_progress"].includes(release.status)) throw new HttpError(422, "Release cannot be approved in its current state");
  const readiness = await getReadiness(user, releaseId);
  if (readiness.openBugs.critical > 0) throw new HttpError(422, "Release has open critical bugs");
  release.status = "approved";
  release.approvedBy = user.id as any;
  release.approvedAt = new Date();
  await release.save();
  await recordAudit({ user, action: "release.approved", entityType: "Release", entityId: release._id, projectId: project._id, metadata: { percentComplete: readiness.percentComplete } });
  return release;
}

export async function shipRelease(user: AuthUser, releaseId: string) {
  const { release, project } = await loadRelease(user, releaseId);
  await authorize(user, "release.manage", { project });
  if (release.status !== "approved") throw new HttpError(422, "Release must be approved before shipping");
  release.status = "released";
  release.releasedAt = new Date();
  await release.save();
  await recordAudit({ user, action: "release.shipped", entityType: "Release", entityId: release._id, projectId: project._id });
  return release;
}
