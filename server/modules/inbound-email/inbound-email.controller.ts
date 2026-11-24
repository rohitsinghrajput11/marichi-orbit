import type { Request, Response } from "express";
import * as service from "./inbound-email.service.js";

export async function inbound(req: Request, res: Response) {
  const secret = String(req.get("x-inbound-secret") ?? req.query.secret ?? "");
  res.json(await service.handleInbound(secret || undefined, req.body ?? {}));
}
