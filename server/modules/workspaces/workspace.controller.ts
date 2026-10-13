import type { Request, Response } from "express";
import * as workspaceService from "./workspace.service.js";

export async function listWorkspaces(req: Request, res: Response) {
  res.json(await workspaceService.listWorkspaces(req.user!, req.validatedQuery));
}

export async function getWorkspace(req: Request, res: Response) {
  res.json(await workspaceService.getWorkspace(req.user!, String(req.params.workspaceId)));
}

export async function createWorkspace(req: Request, res: Response) {
  res.status(201).json(await workspaceService.createWorkspace(req.user!, req.body));
}

export async function updateWorkspace(req: Request, res: Response) {
  res.json(await workspaceService.updateWorkspace(req.user!, String(req.params.workspaceId), req.body));
}

export async function archiveWorkspace(req: Request, res: Response) {
  res.json(await workspaceService.setArchived(req.user!, String(req.params.workspaceId), true));
}

export async function restoreWorkspace(req: Request, res: Response) {
  res.json(await workspaceService.setArchived(req.user!, String(req.params.workspaceId), false));
}
