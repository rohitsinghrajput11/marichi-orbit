import type { Request, Response } from "express";
import * as service from "./push.service.js";

export async function config(_req: Request, res: Response) {
  res.json(service.pushConfig());
}

export async function subscribe(req: Request, res: Response) {
  res.json(await service.subscribe(req.user!, req.body, req.get("user-agent")));
}

export async function unsubscribe(req: Request, res: Response) {
  res.json(await service.unsubscribe(req.user!, req.body.endpoint));
}

export async function test(req: Request, res: Response) {
  res.json(await service.sendTest(req.user!));
}
