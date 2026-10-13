import mongoose from "mongoose";

const separationOfDutiesRuleSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", default: null },
    roleA: { type: String, required: true },
    roleB: { type: String, required: true },
    scope: { type: String, enum: ["same_service_project", "same_org"], required: true },
    action: { type: String, enum: ["block", "flag"], default: "block" },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const SeparationOfDutiesRule = mongoose.model("SeparationOfDutiesRule", separationOfDutiesRuleSchema);
