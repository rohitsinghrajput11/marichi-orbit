import mongoose, { Schema, type Model, type Query, type Types } from "mongoose";

export const ObjectId = Schema.Types.ObjectId;

// Reuse an already-compiled model so tsx watch / test re-imports don't throw
// OverwriteModelError.
export function createModel<T>(name: string, schema: Schema<T>): Model<T> {
  return (mongoose.models[name] as Model<T> | undefined) ?? mongoose.model<T>(name, schema);
}

// ---- Money ----
// Amounts are stored as integers in minor units (paise/cents) to avoid
// floating-point rounding. ₹1,250.50 => { amountMinor: 125050, currency: "INR" }.
export interface Money {
  amountMinor: number;
  currency: string;
}

const currencyField = {
  type: String,
  required: true,
  uppercase: true,
  trim: true,
  match: [/^[A-Z]{3}$/, "currency must be an ISO 4217 code"],
} as const;

const integerValidator = {
  validator: Number.isInteger,
  message: "amountMinor must be an integer (minor units)",
};

export const moneySchema = new Schema<Money>(
  {
    amountMinor: { type: Number, required: true, min: 0, validate: integerValidator },
    currency: currencyField,
  },
  { _id: false },
);

// Same as moneySchema but allows negative values (e.g. a change request that
// reduces scope and cost).
export const signedMoneySchema = new Schema<Money>(
  {
    amountMinor: { type: Number, required: true, validate: integerValidator },
    currency: currencyField,
  },
  { _id: false },
);

// ---- Soft delete ----
export interface SoftDeletable {
  deletedAt?: Date | null;
  deletedBy?: Types.ObjectId | null;
}

interface SoftDeleteQueryOptions {
  withDeleted?: boolean;
}

const SOFT_DELETE_FILTERED_QUERIES = [
  "find",
  "findOne",
  "countDocuments",
  "findOneAndUpdate",
  "updateOne",
  "updateMany",
] as const;

// Adds deletedAt/deletedBy and hides soft-deleted documents from queries.
// Opt out per query with `.setOptions({ withDeleted: true })`, or by filtering
// on deletedAt explicitly. Aggregation pipelines are NOT filtered: add
// `{ $match: { deletedAt: null } }` yourself.
export function softDeletePlugin(schema: Schema): void {
  schema.add({
    deletedAt: { type: Date, default: null },
    deletedBy: { type: ObjectId, ref: "User", default: null },
  });

  for (const query of SOFT_DELETE_FILTERED_QUERIES) {
    schema.pre(query, function (this: Query<unknown, unknown>) {
      const options = this.getOptions() as SoftDeleteQueryOptions;
      if (options.withDeleted || "deletedAt" in this.getFilter()) return;
      this.where({ deletedAt: null });
    });
  }
}

// ---- Validation helpers ----

// Rejects documents where `endPath` is before `startPath`. Runs on save/validate;
// update queries must validate dates in the service layer.
export function validateDateOrder(schema: Schema, startPath: string, endPath: string): void {
  schema.pre("validate", function () {
    const start = this.get(startPath) as Date | null | undefined;
    const end = this.get(endPath) as Date | null | undefined;
    if (start && end && end.getTime() < start.getTime()) {
      this.invalidate(endPath, `${endPath} cannot be before ${startPath}`);
    }
  });
}

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
