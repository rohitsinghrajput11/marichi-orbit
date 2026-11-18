import type { NextFunction, Request, Response } from "express";

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ message: "Route not found" });
}

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ message: err.message });
  }
  if (err?.code === 11000) {
    return res.status(409).json({ message: "Duplicate value", fields: Object.keys(err.keyValue ?? {}) });
  }
  if (err?.name === "ValidationError" || err?.name === "CastError" || err?.name === "MulterError") {
    return res.status(400).json({ message: err.message });
  }
  if (typeof err?.status === "number" && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ message: err.expose === false ? "Bad request" : err.message });
  }
  console.error(err);
  res.status(500).json({ message: "Internal server error" });
}
