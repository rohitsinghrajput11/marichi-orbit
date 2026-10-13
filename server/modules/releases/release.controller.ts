import type { Request, Response } from "express";
import * as releaseService from "./release.service.js";

const releaseId = (req: Request) => String(req.params.releaseId);

export async function listReleases(req: Request, res: Response) {
  res.json(await releaseService.listReleases(req.user!, String(req.params.projectId)));
}

export async function createRelease(req: Request, res: Response) {
  res.status(201).json(await releaseService.createRelease(req.user!, String(req.params.projectId), req.body));
}

export async function updateRelease(req: Request, res: Response) {
  res.json(await releaseService.updateRelease(req.user!, releaseId(req), req.body));
}

export async function getReadiness(req: Request, res: Response) {
  res.json(await releaseService.getReadiness(req.user!, releaseId(req)));
}

export async function approveRelease(req: Request, res: Response) {
  res.json(await releaseService.approveRelease(req.user!, releaseId(req)));
}

export async function shipRelease(req: Request, res: Response) {
  res.json(await releaseService.shipRelease(req.user!, releaseId(req)));
}
