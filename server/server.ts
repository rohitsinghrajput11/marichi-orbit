import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
  console.error("JWT_SECRET must be set in production");
  process.exit(1);
}

const { connectDB } = await import("./config/db.js");
const { app } = await import("./app.js");
const { startJobs } = await import("./modules/jobs/jobs.service.js");

const PORT = process.env.PORT ?? 5000;

await connectDB();

if (process.env.JOBS_ENABLED !== "false") startJobs();

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
