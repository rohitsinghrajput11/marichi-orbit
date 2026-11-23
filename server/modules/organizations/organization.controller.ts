import type { Request, Response } from "express";
import * as organizationService from "./organization.service.js";

export async function getOrganization(req: Request, res: Response) {
  res.json(await organizationService.getOrganization(req.user!));
}

export async function testChat(req: Request, res: Response) {
  res.json(await organizationService.testChat(req.user!));
}

export async function updateOrganization(req: Request, res: Response) {
  res.json(await organizationService.updateOrganization(req.user!, req.body));
}
