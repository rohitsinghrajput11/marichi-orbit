import mongoose from "mongoose";

const leaveSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    type: { type: String, enum: ["vacation", "sick", "personal", "public_holiday", "other"], default: "vacation" },
    halfDay: { type: Boolean, default: false },
    note: { type: String },
    status: { type: String, enum: ["pending", "approved", "rejected", "cancelled"], default: "pending" },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    decidedAt: { type: Date },
    decisionNote: { type: String },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

leaveSchema.index({ orgId: 1, from: 1, to: 1 });
leaveSchema.index({ userId: 1, from: 1 });

export const Leave = mongoose.model("Leave", leaveSchema);
