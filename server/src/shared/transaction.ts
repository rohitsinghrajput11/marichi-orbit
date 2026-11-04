import mongoose, { type ClientSession } from "mongoose";
import { supportsTransactions } from "../config/db.js";

/**
 * Run `fn` inside a MongoDB transaction when the deployment supports it (replica set / sharded).
 * On a standalone server `fn` receives `null` and runs without atomicity; callers still guard state
 * transitions with conditional updates (e.g. `findOneAndUpdate({ status: "x" })`) so duplicate
 * approvals are rejected either way.
 */
export async function withTransaction<T>(fn: (session: ClientSession | null) => Promise<T>): Promise<T> {
  if (!supportsTransactions()) return fn(null);
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result as T;
  } finally {
    await session.endSession();
  }
}

/** Spread into Mongoose options: `{ ...sessionOpt(session) }`. */
export function sessionOpt(session: ClientSession | null): { session?: ClientSession } {
  return session ? { session } : {};
}
