import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { Project } from "../projects/project.model.js";
import { authorize, can, matchingGrants, visibleProjects } from "../roles/authorization.service.js";
import { Client } from "./client.model.js";

const BILLING_FIELDS = ["billingAddress", "taxId", "email"];
const ALL_FIELDS = ["name", "companyName", "email", "billingAddress", "taxId", "contacts", "status"];

async function canViewClient(user: AuthUser, clientId: string) {
  if (await can(user, "client.view", { clientId })) return true;
  const projects = await visibleProjects(user, { clientId });
  for (const project of projects) {
    if (await can(user, "client.view", { project })) return true;
  }
  return false;
}

export async function listClients(user: AuthUser, query: any) {
  const filter: Record<string, any> = { orgId: user.orgId };
  if (query.status) filter.status = query.status;
  if (!(await can(user, "client.view"))) {
    if (user.isExternal) {
      filter._id = user.clientId;
    } else {
      const projects = await visibleProjects(user, { type: "service" });
      filter._id = { $in: projects.map((p) => p.clientId).filter(Boolean) };
    }
  }
  return Client.find(filter).sort({ name: 1 }).lean();
}

export async function getClient(user: AuthUser, clientId: string) {
  const client = await Client.findOne({ _id: clientId, orgId: user.orgId }).lean();
  if (!client || !(await canViewClient(user, clientId))) throw new HttpError(404, "Client not found");
  const projects = await visibleProjects(user, { clientId });
  return { ...client, projects: projects.map((p) => ({ _id: p._id, code: p.code, name: p.name, status: p.status })) };
}

export async function createClient(user: AuthUser, data: any) {
  await authorize(user, "client.manage");
  const grants = await matchingGrants(user, "client.manage");
  if (grants.every((g) => g.conditions.includes("billing_fields_only"))) {
    throw new HttpError(403, "Finance can only edit billing fields of existing clients");
  }
  const client = await Client.create({ ...data, orgId: user.orgId, createdBy: user.id });
  await recordAudit({ user, action: "client.created", entityType: "Client", entityId: client._id, after: client.toObject() });
  return client;
}

export async function updateClient(user: AuthUser, clientId: string, data: any) {
  const client = await Client.findOne({ _id: clientId, orgId: user.orgId });
  if (!client || !(await canViewClient(user, clientId))) throw new HttpError(404, "Client not found");
  await authorize(user, "client.manage", { clientId });

  const grants = await matchingGrants(user, "client.manage", { clientId });
  const billingOnly = grants.every((g) => g.conditions.includes("billing_fields_only"));
  const allowed = billingOnly ? BILLING_FIELDS : ALL_FIELDS;
  const blocked = Object.keys(data).filter((key) => !allowed.includes(key));
  if (blocked.length > 0) throw new HttpError(403, `You cannot edit: ${blocked.join(", ")}`);

  const before = client.toObject();
  for (const field of allowed) {
    if (data[field] !== undefined) client.set(field, data[field]);
  }
  await client.save();
  await recordAudit({ user, action: "client.updated", entityType: "Client", entityId: client._id, before, after: client.toObject() });
  return client;
}

export async function deactivateClient(user: AuthUser, clientId: string) {
  await authorize(user, "client.manage", { clientId });
  const client = await Client.findOne({ _id: clientId, orgId: user.orgId });
  if (!client) throw new HttpError(404, "Client not found");
  const active = await Project.countDocuments({ clientId, status: { $in: ["planned", "active", "on_hold"] } });
  if (active > 0) throw new HttpError(422, `Client still has ${active} active project(s)`);
  client.status = "inactive";
  await client.save();
  await recordAudit({ user, action: "client.deactivated", entityType: "Client", entityId: client._id });
  return client;
}
