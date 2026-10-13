import type { Request, Response } from "express";
import * as sprintService from "./sprint.service.js";

const sprintId = (req: Request) => String(req.params.sprintId);

export async function listSprints(req: Request, res: Response) {
  res.json(await sprintService.listSprints(req.user!, String(req.params.projectId)));
}

export async function createSprint(req: Request, res: Response) {
  res.status(201).json(await sprintService.createSprint(req.user!, String(req.params.projectId), req.body));
}

export async function getVelocity(req: Request, res: Response) {
  res.json(await sprintService.getVelocity(req.user!, String(req.params.projectId)));
}

export async function updateSprint(req: Request, res: Response) {
  res.json(await sprintService.updateSprint(req.user!, sprintId(req), req.body));
}

export async function addItems(req: Request, res: Response) {
  res.json(await sprintService.addItems(req.user!, sprintId(req), req.body.itemIds));
}

export async function removeItems(req: Request, res: Response) {
  res.json(await sprintService.removeItems(req.user!, sprintId(req), req.body.itemIds));
}

export async function startSprint(req: Request, res: Response) {
  res.json(await sprintService.startSprint(req.user!, sprintId(req)));
}

export async function closeSprint(req: Request, res: Response) {
  res.json(await sprintService.closeSprint(req.user!, sprintId(req), req.body));
}

export async function getBoard(req: Request, res: Response) {
  res.json(await sprintService.getBoard(req.user!, sprintId(req)));
}

export async function getBurndown(req: Request, res: Response) {
  res.json(await sprintService.getBurndown(req.user!, sprintId(req)));
}
