import mongoose from "mongoose";

const bookingSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
    hoursPerWeek: { type: Number, required: true, min: 0.5, max: 80 },
    status: { type: String, enum: ["tentative", "confirmed"], default: "confirmed" },
    note: { type: String },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

bookingSchema.index({ orgId: 1, from: 1, to: 1 });
bookingSchema.index({ userId: 1, from: 1 });
bookingSchema.index({ projectId: 1 });

export const Booking = mongoose.model("Booking", bookingSchema);
