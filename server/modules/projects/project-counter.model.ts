import mongoose from "mongoose";

const projectCounterSchema = new mongoose.Schema({
  orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
  prefix: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

projectCounterSchema.index({ orgId: 1, prefix: 1 }, { unique: true });

export const ProjectCounter = mongoose.model("ProjectCounter", projectCounterSchema);
