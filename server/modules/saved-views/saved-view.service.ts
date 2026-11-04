import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { loadVisibleProject } from "../roles/authorization.service.js";
import { SavedView } from "./saved-view.model.js";

export async function listSavedViews(user: AuthUser, query: any) {
  if (!query.projectId) return SavedView.find({ orgId: user.orgId, userId: user.id, projectId: null }).sort({ name: 1 }).lean();
  const project = await loadVisibleProject(user, query.projectId);
  return SavedView.find({ orgId: user.orgId, projectId: project._id, $or: [{ userId: user.id }, { shared: true }] }).populate("userId", "name").sort({ name: 1 }).lean();
}

export async function createSavedView(user: AuthUser, data: any) {
  if (data.projectId) await loadVisibleProject(user, data.projectId);
  if (data.shared && !data.projectId) throw new HttpError(422, "Only project views can be shared");
  return SavedView.create({ ...data, orgId: user.orgId, userId: user.id });
}

async function loadOwnView(user: AuthUser, viewId: string) {
  const view = await SavedView.findOne({ _id: viewId, orgId: user.orgId });
  if (!view || view.userId.toString() !== user.id) throw new HttpError(404, "Saved view not found");
  return view;
}

export async function updateSavedView(user: AuthUser, viewId: string, data: any) {
  const view = await loadOwnView(user, viewId);
  if (data.shared && !view.projectId) throw new HttpError(422, "Only project views can be shared");
  for (const field of ["name", "filters", "sort", "groupBy", "shared"]) {
    if (data[field] !== undefined) view.set(field, data[field] ?? undefined);
  }
  await view.save();
  return view;
}

export async function deleteSavedView(user: AuthUser, viewId: string) {
  const view = await loadOwnView(user, viewId);
  await view.deleteOne();
}
