import type { Request, Response } from "express";
import * as service from "./task-template.service.js";

const id = (req: Request) => String(req.params.templateId);

export async function list(req: Request, res: Response) {
  res.json(await service.listTaskTemplates(req.user!, req.validatedQuery));
}

export async function create(req: Request, res: Response) {
  res.status(201).json(await service.createTaskTemplate(req.user!, req.body));
}

export async function fromItems(req: Request, res: Response) {
  res.status(201).json(await service.templateFromItems(req.user!, req.body));
}

export async function update(req: Request, res: Response) {
  res.json(await service.updateTaskTemplate(req.user!, id(req), req.body));
}

export async function remove(req: Request, res: Response) {
  await service.deleteTaskTemplate(req.user!, id(req));
  res.status(204).end();
}

export async function apply(req: Request, res: Response) {
  res.status(201).json(await service.applyTaskTemplate(req.user!, String(req.params.projectId), id(req), req.body));
}
