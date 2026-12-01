import mongoose from "mongoose";

const auditEventSchema = new mongoose.Schema({
  orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization" },
  actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  action: { type: String, required: true },
  entityType: { type: String, required: true },
  entityId: { type: mongoose.Schema.Types.ObjectId },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project" },
  before: { type: mongoose.Schema.Types.Mixed },
  after: { type: mongoose.Schema.Types.Mixed },
  metadata: { type: mongoose.Schema.Types.Mixed },
  ip: { type: String },
  timestamp: { type: Date, default: Date.now },
});

auditEventSchema.index({ orgId: 1, timestamp: -1 });
auditEventSchema.index({ orgId: 1, entityType: 1, entityId: 1 });
auditEventSchema.index({ orgId: 1, actorId: 1, timestamp: -1 });
auditEventSchema.index({ orgId: 1, projectId: 1, timestamp: -1 });

function blockChanges() {
  throw new Error("Audit events are append-only");
}

auditEventSchema.pre(["updateOne", "updateMany", "findOneAndUpdate", "replaceOne"], blockChanges);
auditEventSchema.pre(["deleteOne", "deleteMany", "findOneAndDelete"], blockChanges);

export const AuditEvent = mongoose.model("AuditEvent", auditEventSchema);
