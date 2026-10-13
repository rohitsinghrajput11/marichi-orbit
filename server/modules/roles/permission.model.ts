import mongoose from "mongoose";

const permissionSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    resource: { type: String, required: true },
    action: { type: String, required: true },
    description: { type: String },
    sensitivity: { type: String, enum: ["public", "internal", "confidential", "restricted"], default: "public" },
  },
  { timestamps: true }
);

export const Permission = mongoose.model("Permission", permissionSchema);
