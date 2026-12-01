import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";

const SLOW_MS = Number(process.env.SLOW_REQUEST_MS ?? 2000);
const startedAt = Date.now();
let lastAlert = 0;

export function log(level: "info" | "warn" | "error", message: string, data: Record<string, unknown> = {}) {
  if (process.env.NODE_ENV === "test" && level !== "error") return;
  const line = JSON.stringify({ time: new Date().toISOString(), level, message, ...data });
  if (level === "error") console.error(line);
  else console.log(line);
}

export function requestContext(req: Request, res: Response, next: NextFunction) {
  const incoming = req.get("x-request-id");
  const id = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  (req as any).requestId = id;
  res.setHeader("X-Request-Id", id);
  const start = process.hrtime.bigint();
  res.on("finish", () => {
    const ms = Math.round(Number(process.hrtime.bigint() - start) / 1e6);
    if (ms >= SLOW_MS) log("warn", "slow request", { requestId: id, method: req.method, path: req.originalUrl.split("?")[0], status: res.statusCode, ms });
  });
  next();
}

export function securityHeaders(req: Request, res: Response, next: NextFunction) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  if (req.path !== "/api/v1/docs") res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  next();
}

export function reportError(err: any, req?: Request) {
  const data = {
    requestId: req ? (req as any).requestId : undefined,
    method: req?.method,
    path: req?.originalUrl.split("?")[0],
    userId: req?.user?.id,
    orgId: req?.user?.orgId,
    error: err?.message,
    stack: err?.stack,
  };
  log("error", "unhandled error", data);
  const url = process.env.ERROR_WEBHOOK_URL;
  if (!url || Date.now() - lastAlert < 60000) return;
  lastAlert = Date.now();
  const text = `Marichi Orbit error: ${data.error ?? "unknown"}${data.path ? ` on ${data.method} ${data.path}` : ""}${data.requestId ? ` (request ${data.requestId})` : ""}`;
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) }).catch(() => {});
}

export function health(_req: Request, res: Response) {
  const db = mongoose.connection.readyState === 1;
  res.status(db ? 200 : 503).json({
    status: db ? "ok" : "degraded",
    db: db ? "connected" : "disconnected",
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    version: process.env.APP_VERSION ?? process.env.npm_package_version ?? "dev",
    time: new Date().toISOString(),
  });
}
