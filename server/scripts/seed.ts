import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

const mongoose = (await import("mongoose")).default;
const { connectDB } = await import("../config/db.js");
const { seedRbac } = await import("../modules/roles/roles.seed.js");
const { Role } = await import("../modules/roles/role.model.js");
const { RoleBinding } = await import("../modules/roles/role-binding.model.js");
const { Organization } = await import("../modules/organizations/organization.model.js");
const { User } = await import("../modules/users/user.model.js");
const { createUserToken } = await import("../modules/auth/auth.service.js");
const { createDefaultTemplates } = await import("../modules/templates/template.service.js");

await connectDB();

const counts = await seedRbac();
console.log(`Permissions: ${counts.permissions}, system roles: ${counts.roles}, field policies: ${counts.fieldPolicies}, SoD rules: ${counts.sodRules}`);

const adminEmail = process.env.BOOTSTRAP_ADMIN_EMAIL;
const orgName = process.env.BOOTSTRAP_ORG_NAME;

if (adminEmail && orgName) {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_PRODUCTION_BOOTSTRAP !== "true") {
    console.log("Skipping bootstrap in production (set ALLOW_PRODUCTION_BOOTSTRAP=true to allow).");
  } else {
    const existing = await User.findOne({ email: adminEmail.toLowerCase() });
    if (existing) {
      console.log(`Bootstrap skipped: ${adminEmail} already exists.`);
    } else {
      const org = await Organization.create({ name: orgName });
      const admin = await User.create({ orgId: org._id, name: process.env.BOOTSTRAP_ADMIN_NAME ?? "Super Admin", email: adminEmail, status: "invited" });
      org.createdBy = admin._id;
      await org.save();
      const superAdmin = await Role.findOne({ orgId: null, code: "SA" });
      await RoleBinding.create({
        orgId: org._id,
        userId: admin._id,
        roleId: superAdmin!._id,
        roleCode: "SA",
        scopeType: "organization",
        scopeId: org._id,
        reason: "bootstrap",
      });
      await createDefaultTemplates(org._id, admin._id);
      const token = await createUserToken(admin._id, "invitation", 72 * 60);
      const appUrl = process.env.APP_BASE_URL ?? "http://localhost:3000";
      console.log(`Created organization "${orgName}" and Super Admin ${adminEmail}.`);
      console.log(`Set the password within 72 hours: POST /api/v1/auth/accept-invitation with token below`);
      console.log(`${appUrl}/accept-invitation?token=${token}`);
    }
  }
}

await mongoose.disconnect();
