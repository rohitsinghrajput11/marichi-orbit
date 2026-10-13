import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { authorize } from "../roles/authorization.service.js";
import { User } from "../users/user.model.js";
import { Team } from "./team.model.js";

async function checkMembers(user: AuthUser, ids: string[]) {
  const count = await User.countDocuments({ _id: { $in: ids }, orgId: user.orgId, isExternal: false });
  if (count !== new Set(ids).size) throw new HttpError(400, "All team members must be internal users of this organization");
}

export async function listTeams(user: AuthUser) {
  await authorize(user, "user.view");
  return Team.find({ orgId: user.orgId }).populate("leadId", "name email").populate("memberIds", "name email").sort({ name: 1 }).lean();
}

export async function createTeam(user: AuthUser, data: any) {
  await authorize(user, "org.settings.manage");
  await checkMembers(user, [...(data.memberIds ?? []), ...(data.leadId ? [data.leadId] : [])]);
  const team = await Team.create({ ...data, orgId: user.orgId });
  await recordAudit({ user, action: "team.created", entityType: "Team", entityId: team._id, after: team.toObject() });
  return team;
}

export async function updateTeam(user: AuthUser, teamId: string, data: any) {
  await authorize(user, "org.settings.manage");
  const team = await Team.findOne({ _id: teamId, orgId: user.orgId });
  if (!team) throw new HttpError(404, "Team not found");
  await checkMembers(user, [...(data.memberIds ?? []), ...(data.leadId ? [data.leadId] : [])]);
  const before = team.toObject();
  for (const field of ["name", "department", "leadId", "memberIds"]) {
    if (data[field] !== undefined) team.set(field, data[field]);
  }
  await team.save();
  await recordAudit({ user, action: "team.updated", entityType: "Team", entityId: team._id, before, after: team.toObject() });
  return team;
}

export async function deleteTeam(user: AuthUser, teamId: string) {
  await authorize(user, "org.settings.manage");
  const team = await Team.findOneAndDelete({ _id: teamId, orgId: user.orgId });
  if (!team) throw new HttpError(404, "Team not found");
  await recordAudit({ user, action: "team.deleted", entityType: "Team", entityId: team._id, before: team.toObject() });
}
