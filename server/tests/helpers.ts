import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, inject } from "vitest";
import { app } from "../app.js";
import { connectDB } from "../config/db.js";
import { createSession } from "../modules/auth/auth.service.js";
import { Client } from "../modules/clients/client.model.js";
import { Organization } from "../modules/organizations/organization.model.js";
import { Project } from "../modules/projects/project.model.js";
import { RoleBinding } from "../modules/roles/role-binding.model.js";
import { Role } from "../modules/roles/role.model.js";
import { seedRbac } from "../modules/roles/roles.seed.js";
import { User } from "../modules/users/user.model.js";
import { Workspace } from "../modules/workspaces/workspace.model.js";

export const api = () => request(app);

export function useTestDatabase() {
  beforeAll(async () => {
    const base = inject("mongoUri");
    const dbName = `test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const uri = base.replace("/?", `/${dbName}?`);
    await connectDB(uri);
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
    await seedRbac();
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}

let counter = 0;

export async function createOrg(name = "Marichi Labs") {
  return Organization.create({ name: `${name} ${++counter}` });
}

export async function createUser(org: any, overrides: Record<string, any> = {}) {
  counter += 1;
  return User.create({
    orgId: org._id,
    name: overrides.name ?? `User ${counter}`,
    email: overrides.email ?? `user${counter}_${Date.now()}@example.com`,
    status: "active",
    ...overrides,
  });
}

export async function bind(user: any, roleCode: string, scopeType: "organization" | "workspace" | "client" | "project" | "work_item", scopeId: any, extra: Record<string, any> = {}) {
  const role = await Role.findOne({ orgId: null, code: roleCode });
  return RoleBinding.create({
    orgId: user.orgId,
    userId: user._id,
    roleId: role!._id,
    roleCode,
    scopeType,
    scopeId,
    projectId: scopeType === "project" ? scopeId : extra.projectId,
    ...extra,
  });
}

export async function tokenFor(user: any) {
  const session = await createSession(user);
  return `Bearer ${session.accessToken}`;
}

export async function createWorkspace(org: any, name = "Delivery") {
  return Workspace.create({ orgId: org._id, name: `${name} ${++counter}` });
}

export async function createClient(org: any, name = "Acme") {
  return Client.create({ orgId: org._id, name: `${name} ${++counter}` });
}

export async function createProject(org: any, workspace: any, overrides: Record<string, any> = {}) {
  counter += 1;
  const type = overrides.type ?? "product";
  return Project.create({
    orgId: org._id,
    workspaceId: workspace._id,
    name: `Project ${counter}`,
    code: `${type === "product" ? "PRD" : "SVC"}-${String(counter).padStart(3, "0")}`,
    type,
    status: "active",
    startDate: new Date(Date.now() - 30 * 24 * 3600 * 1000),
    dueDate: new Date(Date.now() + 90 * 24 * 3600 * 1000),
    ...(type === "product"
      ? { productDetails: { productLine: "Core", releaseVersion: "1.0", targetQuarter: "2026-Q4" } }
      : {
          serviceDetails: {
            sowId: "SOW-1",
            billingModel: "time_and_material",
            contractValue: mongoose.Types.Decimal128.fromString("1000000"),
            budgetAmount: mongoose.Types.Decimal128.fromString("1000000"),
            budgetHours: 100,
            currency: "INR",
          },
        }),
    ...overrides,
  });
}
