import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, select: false },
    avatar: { type: String },
    status: { type: String, enum: ["invited", "active", "suspended", "deactivated"], default: "invited" },
    isExternal: { type: Boolean, default: false },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: "Client" },
    isClientAdmin: { type: Boolean, default: false },
    designation: { type: String },
    department: { type: String, lowercase: true },
    phone: { type: String },
    capacityHoursPerWeek: { type: Number, default: 40 },
    emailNotifications: { type: Boolean, default: true },
    ssoProvider: { type: String, enum: ["google", "microsoft"] },
    ssoSubject: { type: String },
    mfaEnabled: { type: Boolean, default: false },
    mfaSecret: { type: String, select: false },
    mfaRecoveryCodes: { type: [String], select: false },
    failedLoginCount: { type: Number, default: 0 },
    lockedUntil: { type: Date },
    lastLoginAt: { type: Date },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    deactivatedAt: { type: Date },
    leaveEntitlementDaysPerYear: { type: Number },
  },
  { timestamps: true }
);

userSchema.index({ orgId: 1, status: 1 });

export const User = mongoose.model("User", userSchema);
