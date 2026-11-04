import type { Request, Response } from "express";
import * as savedViewService from "./saved-view.service.js";

export async function listSavedViews(req: Request, res: Response) {
  res.json(await savedViewService.listSavedViews(req.user!, req.validatedQuery));
}

export async function createSavedView(req: Request, res: Response) {
  res.status(201).json(await savedViewService.createSavedView(req.user!, req.body));
}

export async function updateSavedView(req: Request, res: Response) {
  res.json(await savedViewService.updateSavedView(req.user!, String(req.params.viewId), req.body));
}

export async function deleteSavedView(req: Request, res: Response) {
  await savedViewService.deleteSavedView(req.user!, String(req.params.viewId));
  res.status(204).end();
}
