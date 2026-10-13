import mongoose from "mongoose";

const fieldPolicySchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", default: null },
    resource: { type: String, required: true },
    field: { type: String, required: true },
    sensitivity: { type: String, enum: ["internal", "confidential", "restricted"], required: true },
    requiredPermission: { type: String, required: true },
  },
  { timestamps: true }
);

fieldPolicySchema.index({ orgId: 1, resource: 1, field: 1 }, { unique: true });

export const FieldPolicy = mongoose.model("FieldPolicy", fieldPolicySchema);
