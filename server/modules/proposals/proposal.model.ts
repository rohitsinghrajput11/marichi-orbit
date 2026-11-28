import mongoose from "mongoose";

const lineSchema = new mongoose.Schema(
  {
    description: { type: String, required: true },
    quantity: { type: Number, required: true, default: 1 },
    rate: { type: mongoose.Schema.Types.Decimal128, required: true },
    amount: { type: mongoose.Schema.Types.Decimal128, required: true },
    milestone: { type: Boolean, default: false },
  },
  { _id: false }
);

const proposalSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    number: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    summary: { type: String },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: "Client" },
    prospect: {
      name: { type: String },
      company: { type: String },
      email: { type: String, lowercase: true, trim: true },
    },
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Workspace", required: true },
    billingModel: { type: String, enum: ["fixed_price", "time_and_material", "retainer", "milestone_based"], default: "fixed_price" },
    currency: { type: String, default: "INR" },
    lines: [lineSchema],
    subtotal: { type: mongoose.Schema.Types.Decimal128, required: true },
    taxPercent: { type: Number, default: 0 },
    taxAmount: { type: mongoose.Schema.Types.Decimal128, required: true },
    total: { type: mongoose.Schema.Types.Decimal128, required: true },
    startDate: { type: Date },
    endDate: { type: Date },
    validUntil: { type: Date },
    terms: { type: String },
    contractText: { type: String },
    requireSignature: { type: Boolean, default: true },
    signature: {
      name: { type: String },
      email: { type: String },
      title: { type: String },
      signedAt: { type: Date },
      ip: { type: String },
      userAgent: { type: String },
      documentHash: { type: String },
    },
    status: { type: String, enum: ["draft", "sent", "accepted", "declined", "expired"], default: "draft" },
    sentAt: { type: Date },
    viewedAt: { type: Date },
    acceptedAt: { type: Date },
    acceptedByName: { type: String },
    declinedAt: { type: Date },
    declineReason: { type: String },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

proposalSchema.index({ orgId: 1, number: 1 }, { unique: true });
proposalSchema.index({ orgId: 1, status: 1, createdAt: -1 });

export const Proposal = mongoose.model("Proposal", proposalSchema);
