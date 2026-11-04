import mongoose from "mongoose";
import { env } from "./env.js";
import { logger } from "./logger.js";

// Unknown filter keys are dropped. Operator injection is prevented upstream: every request input is
// parsed by Zod into primitives before it can reach a query, and Express 5's "simple" query parser
// never produces nested objects.
mongoose.set("strictQuery", true);

let transactionsSupported = false;

export function supportsTransactions(): boolean {
  return transactionsSupported;
}

async function detectTransactions(): Promise<void> {
  if (env.MONGO_TRANSACTIONS === "off") {
    transactionsSupported = false;
    return;
  }
  const db = mongoose.connection.db;
  if (!db) return;
  const hello = (await db.admin().command({ hello: 1 })) as { setName?: string; msg?: string };
  const isReplicaOrSharded = Boolean(hello.setName) || hello.msg === "isdbgrid";
  if (env.MONGO_TRANSACTIONS === "on" && !isReplicaOrSharded) {
    throw new Error("MONGO_TRANSACTIONS=on but MongoDB is a standalone server; transactions need a replica set.");
  }
  transactionsSupported = isReplicaOrSharded;
  if (!transactionsSupported) {
    logger.warn(
      "MongoDB is running standalone: multi-document transactions are disabled. " +
        "Use a single-node replica set for development (see README) to get atomic approvals.",
    );
  }
}

export async function connectDB(uri: string = env.MONGO_URI): Promise<void> {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  await detectTransactions();
  logger.info({ transactions: transactionsSupported }, "MongoDB connected");
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
}
