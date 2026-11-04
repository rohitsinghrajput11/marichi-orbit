import { pino } from "pino";
import { env, isProduction } from "./env.js";

/** Paths that must never reach log output. */
const REDACT = [
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
  "*.password",
  "*.newPassword",
  "*.currentPassword",
  "*.token",
  "*.refreshToken",
  "*.accessToken",
  "*.code",
  "*.recoveryCode",
  "*.secret",
];

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: { paths: REDACT, censor: "[REDACTED]" },
  base: { service: "marichi-orbit" },
  ...(isProduction || env.NODE_ENV === "test"
    ? {}
    : { transport: { target: "pino-pretty", options: { colorize: true, translateTime: "SYS:standard" } } }),
});
