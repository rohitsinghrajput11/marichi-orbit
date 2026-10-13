import mongoose from "mongoose";

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    department: { type: String, lowercase: true },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    leadId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    memberIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true }
);

teamSchema.index({ orgId: 1, name: 1 }, { unique: true });
teamSchema.index({ leadId: 1 });

export const Team = mongoose.model("Team", teamSchema);
