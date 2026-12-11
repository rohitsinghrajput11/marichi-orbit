import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

import bcrypt from "bcryptjs";
const mongoose = (await import("mongoose")).default;
const { connectDB } = await import("../config/db.js");
const { seedRbac } = await import("../modules/roles/roles.seed.js");
const { Role } = await import("../modules/roles/role.model.js");
const { RoleBinding } = await import("../modules/roles/role-binding.model.js");
const { Organization } = await import("../modules/organizations/organization.model.js");
const { User } = await import("../modules/users/user.model.js");
const { createDefaultTemplates } = await import("../modules/templates/template.service.js");

await connectDB();
await seedRbac();

const EMAIL = "rohit@marichisolutions.com";
const PASSWORD = "rohit";
const ORG_NAME = "Marichi Labs";

const existing = await User.findOne({ email: EMAIL }).lean();
if (existing) {
  await User.updateOne({ email: EMAIL }, { password: await bcrypt.hash(PASSWORD, 12), status: "active" });
  console.log(`Updated password for existing user ${EMAIL}`);
} else {
  let org = await Organization.findOne({ name: ORG_NAME }).lean();
  if (!org) org = await Organization.create({ name: ORG_NAME });

  const admin = await User.create({
    orgId: org._id,
    name: "Rohit",
    email: EMAIL,
    password: await bcrypt.hash(PASSWORD, 12),
    status: "active",
  });

  if (!org.createdBy) await Organization.updateOne({ _id: org._id }, { createdBy: admin._id });

  const superAdmin = await Role.findOne({ orgId: null, code: "SA" });
  const existingBinding = await RoleBinding.findOne({ userId: admin._id, roleCode: "SA" });
  if (!existingBinding) {
    await RoleBinding.create({
      orgId: org._id,
      userId: admin._id,
      roleId: superAdmin!._id,
      roleCode: "SA",
      scopeType: "organization",
      scopeId: org._id,
      reason: "bootstrap",
    });
  }

  await createDefaultTemplates(org._id, admin._id);
  console.log(`Created admin: ${EMAIL} with password: ${PASSWORD}`);
}

await mongoose.disconnect();
