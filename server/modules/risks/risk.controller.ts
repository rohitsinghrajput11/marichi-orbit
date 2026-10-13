import type { Request, Response } from "express";
import * as riskService from "./risk.service.js";

export async function listRisks(req: Request, res: Response) {
  res.json(await riskService.listRisks(req.user!, String(req.params.projectId), req.validatedQuery));
}

export async function createRisk(req: Request, res: Response) {
  res.status(201).json(await riskService.createRisk(req.user!, String(req.params.projectId), req.body));
}

export async function updateRisk(req: Request, res: Response) {
  res.json(await riskService.updateRisk(req.user!, String(req.params.riskId), req.body));
}

export async function deleteRisk(req: Request, res: Response) {
  await riskService.deleteRisk(req.user!, String(req.params.riskId));
  res.status(204).end();
}
