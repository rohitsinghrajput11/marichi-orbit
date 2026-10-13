import type { Request, Response } from "express";
import * as teamService from "./team.service.js";

export async function listTeams(req: Request, res: Response) {
  res.json(await teamService.listTeams(req.user!));
}

export async function createTeam(req: Request, res: Response) {
  res.status(201).json(await teamService.createTeam(req.user!, req.body));
}

export async function updateTeam(req: Request, res: Response) {
  res.json(await teamService.updateTeam(req.user!, String(req.params.teamId), req.body));
}

export async function deleteTeam(req: Request, res: Response) {
  await teamService.deleteTeam(req.user!, String(req.params.teamId));
  res.status(204).end();
}
