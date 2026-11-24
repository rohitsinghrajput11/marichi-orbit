import mongoose from "mongoose";

const pushSubscriptionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    userAgent: { type: String },
    lastUsedAt: { type: Date },
  },
  { timestamps: true }
);

pushSubscriptionSchema.index({ userId: 1 });

export const PushSubscription = mongoose.model("PushSubscription", pushSubscriptionSchema);
