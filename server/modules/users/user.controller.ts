import type { Request, Response } from "express";
import * as userService from "./user.service.js";

export async function listUsers(req: Request, res: Response) {
  res.json(await userService.listUsers(req.user!, req.validatedQuery));
}

export async function getUser(req: Request, res: Response) {
  res.json(await userService.getUser(req.user!, String(req.params.userId)));
}

export async function inviteUser(req: Request, res: Response) {
  res.status(201).json(await userService.inviteUser(req.user!, req.body));
}

export async function bulkInvite(req: Request, res: Response) {
  res.json(await userService.bulkInvite(req.user!, req.body.csv));
}

export async function resendInvitation(req: Request, res: Response) {
  await userService.resendInvitation(req.user!, String(req.params.userId));
  res.json({ message: "Invitation sent" });
}

export async function updateUser(req: Request, res: Response) {
  res.json(await userService.updateUser(req.user!, String(req.params.userId), req.body));
}

export async function updateMe(req: Request, res: Response) {
  res.json(await userService.updateUser(req.user!, req.user!.id, req.body));
}

export async function suspendUser(req: Request, res: Response) {
  res.json(await userService.changeStatus(req.user!, String(req.params.userId), "suspended", req.body?.reason));
}

export async function activateUser(req: Request, res: Response) {
  res.json(await userService.changeStatus(req.user!, String(req.params.userId), "active", req.body?.reason));
}

export async function deactivateUser(req: Request, res: Response) {
  res.json(await userService.changeStatus(req.user!, String(req.params.userId), "deactivated", req.body?.reason));
}

export async function revokeSessions(req: Request, res: Response) {
  await userService.revokeSessions(req.user!, String(req.params.userId));
  res.status(204).end();
}

export async function forcePasswordReset(req: Request, res: Response) {
  await userService.forcePasswordReset(req.user!, String(req.params.userId));
  res.status(204).end();
}

export async function exportUsers(req: Request, res: Response) {
  const csv = await userService.exportUsers(req.user!, req.query);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="people-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
}
