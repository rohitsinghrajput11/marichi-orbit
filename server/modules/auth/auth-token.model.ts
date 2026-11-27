import mongoose from "mongoose";

const authTokenSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    purpose: { type: String, enum: ["invitation", "password_reset", "mfa_login", "client_otp", "sso_state", "sso_login", "deliverable_review", "feedback", "calendar_feed", "email_reply", "proposal"], required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date },
    attempts: { type: Number, default: 0 },
    data: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthToken = mongoose.model("AuthToken", authTokenSchema);
