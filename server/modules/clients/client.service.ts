import mongoose from "mongoose";
import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { Project } from "../projects/project.model.js";
import { authorize, can, matchingGrants, visibleProjects } from "../roles/authorization.service.js";
import { Client } from "./client.model.js";
import { User } from "../users/user.model.js";
import { Role } from "../roles/role.model.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { sendEmail } from "../notifications/notification.service.js";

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

async function canViewContracts(user: AuthUser, clientId: string) {
  if (await can(user, "contract.view", { clientId })) return true;
  const projects = await visibleProjects(user, { clientId, type: "service" });
  for (const project of projects) {
    if (await can(user, "contract.view", { project })) return true;
  }
  return false;
}

async function canManageContracts(user: AuthUser, clientId: string) {
  if (await can(user, "contract.manage", { clientId })) return true;
  const projects = await visibleProjects(user, { clientId, type: "service" });
  for (const project of projects) {
    if (await can(user, "contract.manage", { project })) return true;
  }
  return false;
}

async function present(user: AuthUser, client: any) {
  const { contracts, ...rest } = typeof client.toObject === "function" ? client.toObject() : client;
  if (!(await canViewContracts(user, rest._id.toString()))) return rest;
  return { ...rest, contracts: (contracts ?? []).map((c: any) => ({ ...c, value: c.value?.toString() })) };
}

export async function listClientUsers(user: AuthUser, clientId: string) {
  if (!(await canViewClient(user, clientId))) throw new HttpError(403, "Not allowed");
  return User.find({ orgId: user.orgId, clientId, isExternal: true, status: { $nin: ["deactivated"] } })
    .select("name email status isClientAdmin lastLoginAt createdAt")
    .sort({ name: 1 })
    .lean();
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
  const clients = await Client.find(filter).sort({ name: 1 }).lean();
  const result = [];
  for (const client of clients) result.push(await present(user, client));
  return result;
}

export async function getClient(user: AuthUser, clientId: string) {
  const client = await Client.findOne({ _id: clientId, orgId: user.orgId }).lean();
  if (!client || !(await canViewClient(user, clientId))) throw new HttpError(404, "Client not found");
  const projects = await visibleProjects(user, { clientId });
  return { ...(await present(user, client)), projects: projects.map((p) => ({ _id: p._id, code: p.code, name: p.name, status: p.status })) };
}

async function sendWelcome(clientUser: { name: string; email: string }) {
  const url = process.env.APP_BASE_URL ?? "http://localhost:3000";
  return sendEmail(
    clientUser.email,
    `Welcome to Marichi Orbit - Your Client Portal is Ready`,
    `Hi ${clientUser.name},\n\nYour client portal workspace has been created!\n\nYou can access your projects, track progress, review deliverables, and collaborate with our team here:\n${url}/login\n\nHow to log in:\n1. Open ${url}/login\n2. Select "Client Portal (OTP)"\n3. Enter your email (${clientUser.email}) to receive your secure 6-digit one-time code\n4. Enter the code to sign in — no password needed!\n\nWelcome aboard!`
  );
}

export async function createClient(user: AuthUser, data: any, sendInvite = true) {
  await authorize(user, "client.manage");
  const grants = await matchingGrants(user, "client.manage");
  if (grants.every((g) => g.conditions.includes("billing_fields_only"))) {
    throw new HttpError(403, "Finance can only edit billing fields of existing clients");
  }
  const targetEmail = data.email?.toLowerCase().trim() || data.contacts?.find((c: any) => c.email)?.email?.toLowerCase().trim();
  const targetName = data.email ? data.name : (data.contacts?.find((c: any) => c.email)?.name || data.name);
  if (targetEmail && (await User.exists({ email: targetEmail }))) {
    throw new HttpError(409, "A user with this client email already exists");
  }
  const clientRole = targetEmail
    ? await Role.findOne({ baseRoleCode: "CL", isExternal: true, status: "active", $or: [{ orgId: null }, { orgId: user.orgId }] }).sort({ orgId: -1 }).lean()
    : null;
  if (targetEmail && !clientRole) throw new HttpError(422, "Client role is not configured");
  const client = await Client.create({ ...data, orgId: user.orgId, createdBy: user.id, invitePending: !!targetEmail && !sendInvite });
  if (targetEmail) {
    const clientUser = await User.create({ orgId: user.orgId, name: targetName, email: targetEmail, status: "active", isExternal: true, clientId: client._id, isClientAdmin: true });
    await RoleBinding.create({ orgId: user.orgId, userId: clientUser._id, roleId: clientRole!._id, roleCode: clientRole!.code, scopeType: "client", scopeId: client._id, grantedBy: user.id });
    if (sendInvite) await sendWelcome(clientUser);
  }
  await recordAudit({ user, action: "client.created", entityType: "Client", entityId: client._id, after: client.toObject() });
  return present(user, client);
}

export async function sendClientInvite(user: AuthUser, clientId: string) {
  await authorize(user, "client.manage", { clientId });
  const client = await Client.findOne({ _id: clientId, orgId: user.orgId });
  if (!client) throw new HttpError(404, "Client not found");
  if (client.status !== "active") throw new HttpError(422, "Client is inactive");
  const users = await User.find({ orgId: user.orgId, clientId: client._id, isExternal: true, isClientAdmin: true, status: "active" }).select("name email").lean();
  if (users.length === 0) throw new HttpError(422, "This client has no portal login email");
  for (const u of users) await sendWelcome(u);
  client.invitePending = false;
  await client.save();
  await recordAudit({ user, action: "client.invite_sent", entityType: "Client", entityId: client._id });
  return { sent: users.length };
}

export async function sendPendingInvites(user: AuthUser) {
  await authorize(user, "client.manage");
  const clients = await Client.find({ orgId: user.orgId, status: "active", invitePending: true }).select("_id").lean();
  let sent = 0;
  const failed = [];
  for (const client of clients) {
    try {
      sent += (await sendClientInvite(user, client._id.toString())).sent;
    } catch (err: any) {
      failed.push({ clientId: client._id, error: err.message });
    }
  }
  return { clients: clients.length, sent, failed };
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

  if (data.status && data.status !== "active" && client.status === "active") {
    const active = await Project.countDocuments({ clientId: client._id, status: { $in: ["planned", "active", "on_hold"] } });
    if (active > 0) throw new HttpError(422, `Client still has ${active} active project(s)`);
  }
  const before = client.toObject();
  for (const field of allowed) {
    if (data[field] !== undefined) client.set(field, data[field]);
  }
  await client.save();
  await recordAudit({ user, action: "client.updated", entityType: "Client", entityId: client._id, before, after: client.toObject() });
  return present(user, client);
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
  return present(user, client);
}

async function loadForContracts(user: AuthUser, clientId: string) {
  const client = await Client.findOne({ _id: clientId, orgId: user.orgId });
  if (!client || !(await canViewClient(user, clientId)) || !(await canViewContracts(user, clientId))) throw new HttpError(404, "Client not found");
  if (!(await canManageContracts(user, clientId))) throw new HttpError(403, "Missing permission: contract.manage");
  return client;
}

function applyContract(contract: any, data: any) {
  for (const field of ["contractId", "title", "currency", "billingModel", "startDate", "endDate", "status", "fileUrl"]) {
    if (data[field] !== undefined) contract.set(field, data[field]);
  }
  if (data.value !== undefined) contract.set("value", mongoose.Types.Decimal128.fromString(String(data.value)));
  if (contract.startDate && contract.endDate && contract.endDate < contract.startDate) throw new HttpError(400, "End date cannot be before start date");
}

export async function addContract(user: AuthUser, clientId: string, data: any) {
  const client = await loadForContracts(user, clientId);
  if (client.contracts.some((c) => c.contractId === data.contractId)) throw new HttpError(409, "A contract with this ID already exists");
  client.contracts.push({ contractId: data.contractId, title: data.title });
  const contract = client.contracts[client.contracts.length - 1]!;
  applyContract(contract, data);
  await client.save();
  await recordAudit({ user, action: "client.contract_added", entityType: "Client", entityId: client._id, after: contract.toObject() });
  return present(user, client);
}

export async function updateContract(user: AuthUser, clientId: string, contractId: string, data: any) {
  const client = await loadForContracts(user, clientId);
  const contract = client.contracts.id(contractId);
  if (!contract) throw new HttpError(404, "Contract not found");
  if (data.contractId && client.contracts.some((c) => c.contractId === data.contractId && c._id.toString() !== contractId)) {
    throw new HttpError(409, "A contract with this ID already exists");
  }
  const before = contract.toObject();
  applyContract(contract, data);
  await client.save();
  await recordAudit({ user, action: "client.contract_updated", entityType: "Client", entityId: client._id, before, after: contract.toObject() });
  return present(user, client);
}

export async function removeContract(user: AuthUser, clientId: string, contractId: string) {
  const client = await loadForContracts(user, clientId);
  const contract = client.contracts.id(contractId);
  if (!contract) throw new HttpError(404, "Contract not found");
  const before = contract.toObject();
  contract.deleteOne();
  await client.save();
  await recordAudit({ user, action: "client.contract_removed", entityType: "Client", entityId: client._id, before });
  return present(user, client);
}
