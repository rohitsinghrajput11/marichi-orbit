import type { Request, Response } from "express";
import * as authService from "./auth.service.js";
import { userPermissions } from "../roles/authorization.service.js";
import { User } from "../users/user.model.js";
import { RoleBinding } from "../roles/role-binding.model.js";

const ip = (req: Request) => req.ip ?? "";
const agent = (req: Request) => req.headers["user-agent"] ?? "";

export async function login(req: Request, res: Response) {
  const result = await authService.login(req.body.email, req.body.password, ip(req), agent(req));
  res.json(result);
}

export async function verifyMfa(req: Request, res: Response) {
  const result = await authService.verifyMfaLogin(req.body.mfaToken, req.body.code, ip(req), agent(req));
  res.json(result);
}

export async function setupMfa(req: Request, res: Response) {
  const result = await authService.setupMfa(req.user?.id, req.body.mfaToken);
  res.json(result);
}

export async function enableMfa(req: Request, res: Response) {
  const result = await authService.enableMfa(req.body.code, req.user?.id, req.body.mfaToken, ip(req), agent(req));
  res.json(result);
}

export async function disableMfa(req: Request, res: Response) {
  await authService.disableMfa(req.user!.id, req.body.code);
  res.json({ message: "Two-factor authentication disabled" });
}

export async function refresh(req: Request, res: Response) {
  res.json(await authService.refresh(req.body.refreshToken));
}

export async function logout(req: Request, res: Response) {
  await authService.logout(req.user!.sessionId);
  res.status(204).end();
}

export async function logoutAll(req: Request, res: Response) {
  await authService.revokeAllSessions(req.user!.id);
  res.status(204).end();
}

export async function forgotPassword(req: Request, res: Response) {
  await authService.forgotPassword(req.body.email);
  res.json({ message: "If the account exists, a reset link has been sent" });
}

export async function resetPassword(req: Request, res: Response) {
  await authService.resetPassword(req.body.token, req.body.password);
  res.json({ message: "Password updated" });
}

export async function changePassword(req: Request, res: Response) {
  await authService.changePassword(req.user!.id, req.body.currentPassword, req.body.newPassword);
  res.json({ message: "Password changed" });
}

export async function acceptInvitation(req: Request, res: Response) {
  res.json(await authService.acceptInvitation(req.body.token, req.body.password, req.body.name));
}

export async function me(req: Request, res: Response) {
  const user = await User.findById(req.user!.id).lean();
  const bindings = await RoleBinding.find({ userId: req.user!.id, status: "active" })
    .select("roleCode scopeType scopeId projectId expiresAt")
    .lean();
  res.json({ user, bindings, orgPermissions: await userPermissions(req.user!) });
}

export async function ssoStart(req: Request, _res: Response) {
  authService.ssoStart(String(req.params.provider));
}
