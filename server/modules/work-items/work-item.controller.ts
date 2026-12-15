import type { Request, Response } from "express";
import * as workItemService from "./work-item.service.js";

const itemId = (req: Request) => String(req.params.workItemId);
const projectId = (req: Request) => String(req.params.projectId);

export async function listWorkItems(req: Request, res: Response) {
  res.json(await workItemService.listWorkItems(req.user!, projectId(req), req.validatedQuery));
}

export async function createWorkItem(req: Request, res: Response) {
  res.status(201).json(await workItemService.createWorkItem(req.user!, projectId(req), req.body));
}

export async function bulkCreate(req: Request, res: Response) {
  res.status(201).json(await workItemService.bulkCreate(req.user!, projectId(req), req.body));
}

export async function bulkUpdate(req: Request, res: Response) {
  res.json(await workItemService.bulkUpdate(req.user!, projectId(req), req.body));
}

export async function importCsv(req: Request, res: Response) {
  res.json(await workItemService.importCsv(req.user!, projectId(req), req.body.csv, req.body.dryRun, req.body.xlsx));
}

export async function projectOverdue(req: Request, res: Response) {
  res.json(await workItemService.overdueItems(req.user!, projectId(req)));
}

export async function deleteAllWorkItems(req: Request, res: Response) {
  res.json(await workItemService.deleteAllWorkItems(req.user!, projectId(req)));
}

export async function deleteWorkItem(req: Request, res: Response) {
  res.json(await workItemService.deleteWorkItem(req.user!, itemId(req)));
}

export async function myWork(req: Request, res: Response) {
  res.json(await workItemService.myWork(req.user!, req.validatedQuery));
}

export async function getWorkItem(req: Request, res: Response) {
  res.json(await workItemService.getWorkItem(req.user!, itemId(req)));
}

export async function updateWorkItem(req: Request, res: Response) {
  res.json(await workItemService.updateWorkItem(req.user!, itemId(req), req.body));
}

export async function archiveWorkItem(req: Request, res: Response) {
  res.json(await workItemService.setArchived(req.user!, itemId(req), true));
}

export async function restoreWorkItem(req: Request, res: Response) {
  res.json(await workItemService.setArchived(req.user!, itemId(req), false));
}

export async function reschedule(req: Request, res: Response) {
  res.json(await workItemService.reschedule(req.user!, itemId(req), req.body));
}

export async function duplicateWorkItem(req: Request, res: Response) {
  res.status(201).json(await workItemService.duplicateWorkItem(req.user!, itemId(req)));
}

export async function moveWorkItem(req: Request, res: Response) {
  res.json(await workItemService.moveWorkItem(req.user!, itemId(req), req.body.targetProjectId));
}

export async function watch(req: Request, res: Response) {
  res.json(await workItemService.setWatching(req.user!, itemId(req), true, req.body?.userId));
}

export async function unwatch(req: Request, res: Response) {
  res.json(await workItemService.setWatching(req.user!, itemId(req), false, req.body?.userId));
}

export async function addDependency(req: Request, res: Response) {
  res.status(201).json(await workItemService.addDependency(req.user!, itemId(req), req.body));
}

export async function removeDependency(req: Request, res: Response) {
  await workItemService.removeDependency(req.user!, itemId(req), String(req.params.dependencyId));
  res.status(204).end();
}

export async function getHistory(req: Request, res: Response) {
  res.json(await workItemService.getHistory(req.user!, itemId(req)));
}

export async function getActivity(req: Request, res: Response) {
  res.json(await workItemService.getActivity(req.user!, itemId(req)));
}

export async function convert(req: Request, res: Response) {
  res.status(201).json(await workItemService.convertClientRequest(req.user!, itemId(req), req.body));
}

export async function overdue(req: Request, res: Response) {
  res.json(await workItemService.overdueItems(req.user!));
}
