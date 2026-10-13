import mongoose from "mongoose";

const timerSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
  workItemId: { type: mongoose.Schema.Types.ObjectId, ref: "WorkItem", required: true },
  startedAt: { type: Date, default: Date.now },
});

export const Timer = mongoose.model("Timer", timerSchema);
