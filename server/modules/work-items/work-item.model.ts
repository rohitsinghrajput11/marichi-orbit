import mongoose from "mongoose";

export const WORK_ITEM_TYPES = ["epic", "user_story", "feature", "task", "subtask", "bug", "deliverable", "client_request"];

export const WORK_ITEM_STATUSES = [
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "done",
  "blocked",
  "cancelled",
  "submitted_to_client",
  "accepted",
  "rejected",
];

const checklistItemSchema = new mongoose.Schema({ text: { type: String, required: true }, done: { type: Boolean, default: false } });

const workItemSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String },
    type: { type: String, enum: WORK_ITEM_TYPES, default: "task" },
    status: { type: String, enum: WORK_ITEM_STATUSES, default: "todo" },
    priority: { type: String, enum: ["critical", "high", "medium", "low"], default: "medium" },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: "Client" },
    parentId: { type: mongoose.Schema.Types.ObjectId, ref: "WorkItem" },
    ancestorIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "WorkItem" }],
    depth: { type: Number, default: 1 },
    assigneeId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reporterId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    watcherIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    startDate: { type: Date },
    dueDate: { type: Date },
    estimateHours: { type: Number, min: 0 },
    storyPoints: { type: Number, min: 0 },
    acceptanceCriteria: [checklistItemSchema],
    checklist: [checklistItemSchema],
    visibility: { type: String, enum: ["internal", "shared"], default: "internal" },
    sprintId: { type: mongoose.Schema.Types.ObjectId, ref: "Sprint" },
    releaseId: { type: mongoose.Schema.Types.ObjectId, ref: "Release" },
    milestoneId: { type: mongoose.Schema.Types.ObjectId, ref: "Milestone" },
    labels: [{ type: String }],
    billable: { type: Boolean },
    severity: { type: String, enum: ["critical", "major", "minor", "trivial"] },
    stepsToReproduce: { type: String },
    environment: { type: String },
    blockedReason: { type: String },
    blockedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    blockedByEmail: { type: String, lowercase: true, trim: true },
    blockedByName: { type: String, trim: true },
    clientEmail: { type: String, lowercase: true, trim: true },
    clientDeliverableNote: { type: String },
    deliverableAttachmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Attachment" },
    customFields: { type: Map, of: mongoose.Schema.Types.Mixed, default: {} },
    clientDecision: { type: String, enum: ["pending", "accepted", "rejected"] },
    convertedToId: { type: mongoose.Schema.Types.ObjectId },
    needsReassignment: { type: Boolean, default: false },
    completedAt: { type: Date },
    recurrence: {
      type: new mongoose.Schema(
        {
          frequency: { type: String, enum: ["daily", "weekly", "monthly"], required: true },
          interval: { type: Number, min: 1, max: 12, default: 1 },
          until: { type: Date },
        },
        { _id: false }
      ),
      default: undefined,
    },
    recurrenceNextId: { type: mongoose.Schema.Types.ObjectId, ref: "WorkItem" },
    archivedAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

workItemSchema.index({ orgId: 1, key: 1 }, { unique: true });
workItemSchema.index({ projectId: 1, status: 1 });
workItemSchema.index({ assigneeId: 1, status: 1, dueDate: 1 });
workItemSchema.index({ parentId: 1 });
workItemSchema.index({ sprintId: 1 });
workItemSchema.index({ milestoneId: 1 });
workItemSchema.index({ projectId: 1, archivedAt: 1, createdAt: -1 });
workItemSchema.index({ projectId: 1, archivedAt: 1, updatedAt: -1 });
workItemSchema.index({ projectId: 1, type: 1, status: 1 });
workItemSchema.index({ projectId: 1, completedAt: -1 });
workItemSchema.index({ orgId: 1, archivedAt: -1 });
workItemSchema.index({ title: "text", description: "text" });

export const WorkItem = mongoose.model("WorkItem", workItemSchema);
