import mongoose, { type ClientSession } from "mongoose";

const MONGO_URI = process.env.MONGO_URI ?? "mongodb://127.0.0.1:27017/marichi-orbit";

let replicaSet = false;

export async function connectDB(uri = MONGO_URI) {
  try {
    await mongoose.connect(uri);
    const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
    replicaSet = Boolean(hello.setName);
    console.log(`MongoDB connected${replicaSet ? "" : " (standalone: transactions disabled)"}`);
  } catch (err) {
    console.error("MongoDB connection error:", err);
    process.exit(1);
  }
}

export async function withTransaction<T>(fn: (session: ClientSession | undefined) => Promise<T>): Promise<T> {
  if (!replicaSet) return fn(undefined);
  const session = await mongoose.startSession();
  try {
    let result: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result!;
  } finally {
    await session.endSession();
  }
}
