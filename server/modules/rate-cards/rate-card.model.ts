import mongoose from "mongoose";

const entrySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  designation: { type: String },
  billRate: { type: mongoose.Schema.Types.Decimal128, required: true },
  costRate: { type: mongoose.Schema.Types.Decimal128, required: true },
  effectiveFrom: { type: Date, required: true },
  effectiveTo: { type: Date },
});

const rateCardSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project" },
    currency: { type: String, default: "INR", uppercase: true },
    status: { type: String, enum: ["pending_approval", "active", "retired"], default: "pending_approval" },
    entries: [entrySchema],
    pendingChange: {
      type: new mongoose.Schema(
        {
          name: { type: String },
          entries: [entrySchema],
          requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
          requestedAt: { type: Date },
        },
        { _id: false }
      ),
      default: undefined,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedAt: { type: Date },
  },
  { timestamps: true }
);

rateCardSchema.index({ orgId: 1, projectId: 1, status: 1 });

export const RateCard = mongoose.model("RateCard", rateCardSchema);
