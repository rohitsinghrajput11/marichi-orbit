import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
  console.error("JWT_SECRET must be set in production");
  process.exit(1);
}

const { connectDB } = await import("./config/db.js");
const { app } = await import("./app.js");
const { startJobs } = await import("./modules/jobs/jobs.service.js");
const { log, reportError } = await import("./middleware/observability.middleware.js");
const mongoose = (await import("mongoose")).default;

const PORT = process.env.PORT ?? 5000;

process.on("unhandledRejection", (reason) => reportError(reason instanceof Error ? reason : new Error(String(reason))));
process.on("uncaughtException", (err) => {
  reportError(err);
  process.exit(1);
});

if (process.env.NODE_ENV === "production" && process.env.TRUST_PROXY !== "true") {
  log("warn", "TRUST_PROXY is not true: behind the Next.js proxy or a load balancer every user shares one IP for rate limits");
}

await connectDB();

if (process.env.JOBS_ENABLED !== "false") startJobs();

const server = app.listen(PORT, () => {
  log("info", `Server running on port ${PORT}`);
});

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log("info", `${signal} received, shutting down`);
  const force = setTimeout(() => process.exit(1), 10000);
  force.unref();
  server.close(async () => {
    await mongoose.disconnect().catch(() => {});
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
