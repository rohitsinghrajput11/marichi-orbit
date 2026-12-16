import type { Request, Response } from "express";
import * as projectService from "./project.service.js";

const projectId = (req: Request) => String(req.params.projectId);

export async function listProjects(req: Request, res: Response) {
  res.json(await projectService.listProjects(req.user!, req.validatedQuery));
}

export async function listCustomFieldDefs(req: Request, res: Response) {
  res.json(await projectService.listCustomFieldDefs(req.user!, req.validatedQuery.type));
}

export async function getProject(req: Request, res: Response) {
  res.json(await projectService.getProject(req.user!, projectId(req)));
}

export async function getRoadmap(req: Request, res: Response) {
  res.json(await projectService.getRoadmap(req.user!, projectId(req)));
}

export async function createProject(req: Request, res: Response) {
  res.status(201).json(await projectService.createProject(req.user!, req.body));
}

export async function updateProject(req: Request, res: Response) {
  res.json(await projectService.updateProject(req.user!, projectId(req), req.body));
}

export async function changeType(req: Request, res: Response) {
  res.json(await projectService.changeType(req.user!, projectId(req), req.body));
}

export async function archiveProject(req: Request, res: Response) {
  res.json(await projectService.archiveProject(req.user!, projectId(req), true));
}

export async function unarchiveProject(req: Request, res: Response) {
  res.json(await projectService.archiveProject(req.user!, projectId(req), false));
}

export async function deleteProject(req: Request, res: Response) {
  await projectService.deleteProject(req.user!, projectId(req));
  res.status(204).end();
}

export async function cloneProject(req: Request, res: Response) {
  res.status(201).json(await projectService.cloneProject(req.user!, projectId(req), req.body));
}

export async function listMembers(req: Request, res: Response) {
  res.json(await projectService.listMembers(req.user!, projectId(req)));
}

export async function addMember(req: Request, res: Response) {
  res.status(201).json(await projectService.addMember(req.user!, projectId(req), req.body));
}

export async function removeMember(req: Request, res: Response) {
  res.json(await projectService.removeMember(req.user!, projectId(req), String(req.params.bindingId)));
}

export async function assignTeam(req: Request, res: Response) {
  res.json(await projectService.assignTeam(req.user!, projectId(req), String(req.body.teamId)));
}
