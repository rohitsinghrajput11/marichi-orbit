import mongoose from "mongoose";

const jobRunSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true },
    lastRun: { type: String, default: "" },
  },
  { timestamps: true }
);

export const JobRun = mongoose.model("JobRun", jobRunSchema);
