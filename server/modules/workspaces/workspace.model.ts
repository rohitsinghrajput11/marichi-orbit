import mongoose from "mongoose";

const workspaceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String },
    type: { type: String, enum: ["business_unit", "product_line", "client_portfolio", "other"], default: "business_unit" },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    status: { type: String, enum: ["active", "archived"], default: "active" },
    financeVisibleToProgramManager: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

workspaceSchema.index({ orgId: 1, name: 1 }, { unique: true });

export const Workspace = mongoose.model("Workspace", workspaceSchema);
