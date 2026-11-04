import { existsSync } from "node:fs";
import { z } from "zod";

// Load .env for local development when present. Real deployments inject environment variables.
if (process.env.NODE_ENV !== "test" && existsSync(".env")) {
  process.loadEnvFile(".env");
}

const bool = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");

const csv = z.string().transform((v) =>
  v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  APP_BASE_URL: z.url().default("http://localhost:5173"),
  API_BASE_URL: z.url().default("http://localhost:5000"),
  TRUST_PROXY: z.string().default("false"),
  CORS_ORIGINS: csv.default([]),
  BODY_LIMIT: z.string().default("1mb"),

  MONGO_URI: z.string().min(1).default("mongodb://127.0.0.1:27017/marichi-orbit"),
  /** auto = use transactions only when connected to a replica set / sharded cluster. */
  MONGO_TRANSACTIONS: z.enum(["auto", "on", "off"]).default("auto"),

  JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
  JWT_ISSUER: z.string().default("marichi-orbit"),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  /** Absolute session lifetime. Also bounds the "mfa_recent" (12 h) condition. */
  SESSION_MAX_HOURS: z.coerce.number().int().min(1).max(24).default(12),
  /** Default idle timeout (AU-6); organizations can override it in their security settings. */
  SESSION_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  /** 32-byte key, base64 encoded, used for AES-256-GCM encryption of TOTP secrets. */
  DATA_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "DATA_ENCRYPTION_KEY must be 32 bytes, base64 encoded"),
  COOKIE_SECURE: bool.optional(),

  PASSWORD_MIN_LENGTH: z.coerce.number().int().min(12).default(12),
  LOGIN_MAX_FAILED_ATTEMPTS: z.coerce.number().int().min(3).default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).default(15),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().default(15 * 60 * 1000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().default(20),
  API_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().default(600),
  INVITATION_TTL_HOURS: z.coerce.number().int().default(72),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().default(30),

  STORAGE_DRIVER: z.enum(["local"]).default("local"),
  UPLOAD_DIR: z.string().default("./storage/uploads"),
  UPLOAD_MAX_BYTES: z.coerce.number().int().default(100 * 1024 * 1024),

  EMAIL_DRIVER: z.enum(["log", "smtp"]).default("log"),
  EMAIL_FROM: z.string().default("Marichi Orbit <no-reply@example.com>"),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().optional(),
  SMTP_SECURE: bool.optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),

  SSO_REDIRECT_BASE_URL: z.url().optional(),
  SSO_GOOGLE_CLIENT_ID: z.string().optional(),
  SSO_GOOGLE_CLIENT_SECRET: z.string().optional(),
  SSO_MICROSOFT_TENANT_ID: z.string().optional(),
  SSO_MICROSOFT_CLIENT_ID: z.string().optional(),
  SSO_MICROSOFT_CLIENT_SECRET: z.string().optional(),

  JOBS_ENABLED: bool.default(true),
  API_DOCS_ENABLED: bool.default(true),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    // Logger is not available yet (it depends on env); fail fast with a readable message.
    console.error(`Invalid environment configuration:\n${issues}\nSee .env.example.`);
    process.exit(1);
  }
  const env = parsed.data;
  if (env.NODE_ENV === "production" && env.EMAIL_DRIVER === "smtp" && !env.SMTP_HOST) {
    console.error("EMAIL_DRIVER=smtp requires SMTP_HOST");
    process.exit(1);
  }
  return env;
}

export const env = loadEnv();
export const isProduction = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";
export const cookieSecure = env.COOKIE_SECURE ?? isProduction;
