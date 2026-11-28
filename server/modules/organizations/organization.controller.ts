import type { Request, Response } from "express";
import * as branding from "./branding.service.js";
import * as organizationService from "./organization.service.js";

export async function getOrganization(req: Request, res: Response) {
  res.json(await organizationService.getOrganization(req.user!));
}

export async function uploadLogo(req: Request, res: Response) {
  res.json(await branding.uploadLogo(req.user!, req.file));
}

export async function removeLogo(req: Request, res: Response) {
  res.json(await branding.removeLogo(req.user!));
}

export async function getLogo(req: Request, res: Response) {
  const logo = await branding.getLogo(req.user!);
  res.setHeader("Content-Type", logo.contentType);
  res.setHeader("Cache-Control", "private, max-age=300");
  res.send(logo.data);
}

export async function testChat(req: Request, res: Response) {
  res.json(await organizationService.testChat(req.user!));
}

export async function updateOrganization(req: Request, res: Response) {
  res.json(await organizationService.updateOrganization(req.user!, req.body));
}
