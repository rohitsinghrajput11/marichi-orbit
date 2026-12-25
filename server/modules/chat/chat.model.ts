import mongoose from "mongoose";

const conversationSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    type: { type: String, enum: ["direct", "group"], required: true },
    name: { type: String, trim: true },
    memberIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    lastMessageAt: { type: Date, default: Date.now },
    // { userId -> ISO timestamp } — cleared when stale (>5s old)
    typing: { type: Map, of: Date, default: {} },
  },
  { timestamps: true }
);

conversationSchema.index({ orgId: 1, memberIds: 1 });

const messageSchema = new mongoose.Schema(
  {
    conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "ChatConversation", required: true },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, trim: true, maxlength: 4000, default: "" },
    attachments: [
      {
        fileName: { type: String, required: true },
        mimeType: { type: String, default: "application/octet-stream" },
        size: { type: Number, default: 0 },
        storageKey: { type: String, required: true, select: false },
      },
    ],
    // array of userIds who have seen this message
    seenBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true }
);

messageSchema.index({ conversationId: 1, createdAt: -1 });

export const ChatConversation = mongoose.model("ChatConversation", conversationSchema);
export const ChatMessage = mongoose.model("ChatMessage", messageSchema);
