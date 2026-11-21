import mongoose from "mongoose";

const clientSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true },
    companyName: { type: String, trim: true },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: "Organization", required: true },
    contacts: [
      {
        name: { type: String, required: true },
        email: { type: String, lowercase: true },
        phone: { type: String },
        title: { type: String },
        isPrimary: { type: Boolean, default: false },
      },
    ],
    contracts: [
      {
        contractId: { type: String, required: true, trim: true },
        title: { type: String, required: true, trim: true },
        value: { type: mongoose.Schema.Types.Decimal128 },
        currency: { type: String, uppercase: true, default: "INR" },
        billingModel: { type: String, enum: ["fixed_price", "time_and_material", "retainer", "milestone_based"] },
        startDate: { type: Date },
        endDate: { type: Date },
        status: { type: String, enum: ["draft", "active", "expired", "terminated"], default: "draft" },
        fileUrl: { type: String },
      },
    ],
    billingAddress: { type: String },
    taxId: { type: String },
    status: { type: String, enum: ["active", "inactive"], default: "active" },
    invitePending: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

clientSchema.index({ orgId: 1, name: 1 }, { unique: true });

export const Client = mongoose.model("Client", clientSchema);
