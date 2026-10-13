import type { Request, Response } from "express";
import * as milestoneService from "./milestone.service.js";

export async function listMilestones(req: Request, res: Response) {
  res.json(await milestoneService.listMilestones(req.user!, String(req.params.projectId)));
}

export async function createMilestone(req: Request, res: Response) {
  res.status(201).json(await milestoneService.createMilestone(req.user!, String(req.params.projectId), req.body));
}

export async function updateMilestone(req: Request, res: Response) {
  res.json(await milestoneService.updateMilestone(req.user!, String(req.params.milestoneId), req.body));
}

export async function deleteMilestone(req: Request, res: Response) {
  await milestoneService.deleteMilestone(req.user!, String(req.params.milestoneId));
  res.status(204).end();
}

export async function markInvoiced(req: Request, res: Response) {
  res.json(await milestoneService.markInvoiced(req.user!, String(req.params.milestoneId)));
}
