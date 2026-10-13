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
    billingAddress: { type: String },
    taxId: { type: String },
    status: { type: String, enum: ["active", "inactive"], default: "active" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

clientSchema.index({ orgId: 1, name: 1 }, { unique: true });

export const Client = mongoose.model("Client", clientSchema);
