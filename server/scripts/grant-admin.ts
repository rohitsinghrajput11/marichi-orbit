import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

const mongoose = (await import("mongoose")).default;
const { connectDB } = await import("../config/db.js");
const { User } = await import("../modules/users/user.model.js");
const { Role } = await import("../modules/roles/role.model.js");
const { RoleBinding } = await import("../modules/roles/role-binding.model.js");

await connectDB();

const targetEmail = (process.argv[2] ?? "anushka@marichisolutions.com").toLowerCase().trim();

const user = await User.findOne({ email: targetEmail });
if (!user) {
  console.error(`User with email "${targetEmail}" not found.`);
  process.exit(1);
}

const saRole = await Role.findOne({ code: "SA", status: "active" });
if (!saRole) {
  console.error(`Super Admin ("SA") role not found.`);
  process.exit(1);
}

const existing = await RoleBinding.findOne({
  userId: user._id,
  roleCode: "SA",
  status: "active",
});

if (existing) {
  console.log(`User ${targetEmail} is ALREADY a Super Admin!`);
} else {
  await RoleBinding.create({
    orgId: user.orgId,
    userId: user._id,
    roleId: saRole._id,
    roleCode: "SA",
    scopeType: "organization",
    scopeId: user.orgId,
    status: "active",
    reason: "grant-admin CLI script",
  });
  console.log(`Successfully granted Super Admin (SA) role to ${targetEmail} for organization ${user.orgId}!`);
}

await mongoose.disconnect();
