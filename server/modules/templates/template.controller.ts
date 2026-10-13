import type { Request, Response } from "express";
import * as templateService from "./template.service.js";

export async function listTemplates(req: Request, res: Response) {
  res.json(await templateService.listTemplates(req.user!, req.validatedQuery));
}

export async function getTemplate(req: Request, res: Response) {
  res.json(await templateService.getTemplate(req.user!, String(req.params.templateId)));
}

export async function createTemplate(req: Request, res: Response) {
  res.status(201).json(await templateService.createTemplate(req.user!, req.body));
}

export async function createFromProject(req: Request, res: Response) {
  res.status(201).json(await templateService.saveProjectAsTemplate(req.user!, req.body.projectId, req.body.name));
}

export async function updateTemplate(req: Request, res: Response) {
  res.json(await templateService.updateTemplate(req.user!, String(req.params.templateId), req.body));
}
