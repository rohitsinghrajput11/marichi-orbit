import type { Request, Response } from "express";
import * as service from "./insight.service.js";

export async function workload(req: Request, res: Response) {
  res.json(await service.workload(req.user!, req.validatedQuery));
}

export async function healthCheck(req: Request, res: Response) {
  res.json(await service.healthCheck(req.user!, String(req.params.projectId)));
}

export async function activity(req: Request, res: Response) {
  res.json(await service.activity(req.user!, req.validatedQuery));
}

export async function profitability(req: Request, res: Response) {
  res.json(await service.profitability(req.user!, req.validatedQuery));
}
