import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

const to = process.argv[2];
if (!to) {
  console.error("Usage: npm run test-email -- someone@example.com");
  process.exit(1);
}

const { emailDriver, deliverEmail } = await import("../modules/notifications/mailer.js");

if (emailDriver() !== "smtp") {
  console.error("EMAIL_DRIVER is not smtp, so emails are only printed to the console. Set EMAIL_DRIVER=smtp in .env");
  process.exit(1);
}
for (const key of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "EMAIL_FROM"]) {
  if (!process.env[key]) console.warn(`Warning: ${key} is empty`);
}

const status = await deliverEmail(to, "Marichi Orbit test email", `This is a test email from Marichi Orbit.\n\nIf you can read this, SMTP is working.\n${process.env.APP_BASE_URL ?? "http://localhost:3000"}/login`);
console.log(status === "sent" ? `Sent to ${to}` : "Sending failed, see the error above");
process.exit(status === "sent" ? 0 : 1);
