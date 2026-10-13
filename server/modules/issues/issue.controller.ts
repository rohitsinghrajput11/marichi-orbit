import type { Request, Response } from "express";
import * as issueService from "./issue.service.js";

export async function listIssues(req: Request, res: Response) {
  res.json(await issueService.listIssues(req.user!, String(req.params.projectId), req.validatedQuery));
}

export async function createIssue(req: Request, res: Response) {
  res.status(201).json(await issueService.createIssue(req.user!, String(req.params.projectId), req.body));
}

export async function updateIssue(req: Request, res: Response) {
  res.json(await issueService.updateIssue(req.user!, String(req.params.issueId), req.body));
}

export async function deleteIssue(req: Request, res: Response) {
  await issueService.deleteIssue(req.user!, String(req.params.issueId));
  res.status(204).end();
}
