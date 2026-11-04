import mongoose, { Schema, type ClientSession } from "mongoose";

/** Atomic per-key sequences (project codes, task numbers, CR numbers). */
interface ICounter {
  _id: string;
  seq: number;
}

const counterSchema = new Schema<ICounter>({ _id: { type: String, required: true }, seq: { type: Number, default: 0 } });

export const Counter = mongoose.model<ICounter>("Counter", counterSchema);

export async function nextSequence(key: string, session?: ClientSession | null): Promise<number> {
  const doc = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: "after", ...(session ? { session } : {}) },
  ).lean();
  return doc!.seq;
}
