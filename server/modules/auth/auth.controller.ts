import type { Request, Response } from "express";
import * as authService from "./auth.service.js";
import * as ssoService from "./sso.service.js";
import { userPermissions } from "../roles/authorization.service.js";
import { User } from "../users/user.model.js";
import { RoleBinding } from "../roles/role-binding.model.js";

const ip = (req: Request) => req.ip ?? "";
const agent = (req: Request) => req.headers["user-agent"] ?? "";
const ACCESS_COOKIE = "orbit.access";
const REFRESH_COOKIE = "orbit.refresh";
const cookieOptions = (maxAge: number, path = "/") => ({
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === "true" || process.env.NODE_ENV === "production",
  sameSite: (process.env.COOKIE_SAME_SITE ?? "lax") as "strict" | "lax" | "none",
  maxAge,
  path,
});

function setSessionCookies(res: Response, result: any) {
  if (!result?.accessToken || !result.refreshToken) return result;
  res.cookie(ACCESS_COOKIE, result.accessToken, cookieOptions(result.expiresIn * 1000));
  res.cookie(REFRESH_COOKIE, result.refreshToken, cookieOptions(12 * 60 * 60 * 1000, "/api/v1/auth"));
  return result;
}

function clearSessionCookies(res: Response) {
  res.clearCookie(ACCESS_COOKIE, cookieOptions(0));
  res.clearCookie(REFRESH_COOKIE, cookieOptions(0, "/api/v1/auth"));
}

export async function login(req: Request, res: Response) {
  const result = await authService.login(req.body.email, req.body.password, ip(req), agent(req));
  res.json(setSessionCookies(res, result));
}

export async function requestClientOtp(req: Request, res: Response) {
  res.json(await authService.requestClientOtp(req.body.email));
}

export async function verifyClientOtp(req: Request, res: Response) {
  res.json(setSessionCookies(res, await authService.verifyClientOtp(req.body.email, req.body.code, ip(req), agent(req))));
}

export async function verifyMfa(req: Request, res: Response) {
  const result = await authService.verifyMfaLogin(req.body.mfaToken, req.body.code, ip(req), agent(req));
  res.json(setSessionCookies(res, result));
}

export async function setupMfa(req: Request, res: Response) {
  const result = await authService.setupMfa(req.user?.id, req.body?.mfaToken);
  res.json(result);
}

export async function enableMfa(req: Request, res: Response) {
  const result = await authService.enableMfa(req.body.code, req.user?.id, req.body.mfaToken, ip(req), agent(req));
  res.json(setSessionCookies(res, result));
}

export async function disableMfa(req: Request, res: Response) {
  await authService.disableMfa(req.user!.id, req.body.code);
  res.json({ message: "Two-factor authentication disabled" });
}

export async function refresh(req: Request, res: Response) {
  const refreshToken = req.cookies?.[REFRESH_COOKIE] ?? req.body?.refreshToken;
  if (!refreshToken) return res.status(401).json({ message: "Refresh session missing" });
  res.json(setSessionCookies(res, await authService.refresh(refreshToken)));
}

export async function logout(req: Request, res: Response) {
  await authService.logout(req.user!.sessionId);
  clearSessionCookies(res);
  res.status(204).end();
}

export async function logoutAll(req: Request, res: Response) {
  await authService.revokeAllSessions(req.user!.id);
  clearSessionCookies(res);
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
  await authService.changePassword(req.user!.id, req.body.currentPassword, req.body.newPassword, req.user!.sessionId);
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

export async function ssoProviders(_req: Request, res: Response) {
  res.json({ providers: ssoService.enabledProviders() });
}

export async function ssoStart(req: Request, res: Response) {
  res.redirect(await ssoService.startSso(String(req.params.provider)));
}

export async function ssoCallback(req: Request, res: Response) {
  try {
    const code = await ssoService.handleCallback(String(req.params.provider), req.query);
    res.redirect(ssoService.loginRedirect({ sso: code }));
  } catch (err) {
    res.redirect(ssoService.loginRedirect({ ssoError: err instanceof Error ? err.message : "SSO sign-in failed" }));
  }
}

export async function ssoExchange(req: Request, res: Response) {
  res.json(setSessionCookies(res, await ssoService.exchangeCode(req.body.code, ip(req), agent(req))));
}
