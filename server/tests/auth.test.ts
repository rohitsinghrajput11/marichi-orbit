import jwt from "jsonwebtoken";
import { generateSync } from "otplib";
import { describe, expect, it } from "vitest";
import { createUserToken } from "../modules/auth/auth.service.js";
import { AuthToken } from "../modules/auth/auth-token.model.js";
import { Session } from "../modules/auth/session.model.js";
import { AuditEvent } from "../modules/audit/audit-event.model.js";
import { User } from "../modules/users/user.model.js";
import { api, bind, createOrg, createUser, createWorkspace, createProject, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

const PASSWORD = "correct-horse-battery";

async function invitedUser(org: any, email: string) {
  const user = await createUser(org, { email, status: "invited" });
  const token = await createUserToken(user._id, "invitation", 60);
  return { user, token };
}

describe("authentication", () => {
  it("accepts an invitation, logs in and returns the profile", async () => {
    const org = await createOrg();
    const { token } = await invitedUser(org, "new.member@example.com");

    const accepted = await api().post("/api/v1/auth/accept-invitation").send({ token, password: PASSWORD });
    expect(accepted.status).toBe(200);

    const reused = await api().post("/api/v1/auth/accept-invitation").send({ token, password: PASSWORD });
    expect(reused.status).toBe(400);

    const login = await api().post("/api/v1/auth/login").send({ email: "new.member@example.com", password: PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.accessToken).toBeTruthy();

    const me = await api().get("/api/v1/auth/me").set("Authorization", `Bearer ${login.body.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("new.member@example.com");
    expect(me.body.user.password).toBeUndefined();
    expect(await AuditEvent.countDocuments({ action: "auth.login" })).toBeGreaterThan(0);
  });

  it("enforces the 12 character password policy", async () => {
    const org = await createOrg();
    const { token } = await invitedUser(org, "short.pw@example.com");
    const res = await api().post("/api/v1/auth/accept-invitation").send({ token, password: "short" });
    expect(res.status).toBe(400);
  });

  it("rejects missing, invalid and expired tokens with 401", async () => {
    expect((await api().get("/api/v1/projects")).status).toBe(401);
    expect((await api().get("/api/v1/projects").set("Authorization", "Bearer nope")).status).toBe(401);

    const org = await createOrg();
    const user = await createUser(org);
    const expired = jwt.sign({ sub: user._id.toString(), sid: "x", type: "access" }, process.env.JWT_SECRET!, { expiresIn: -10 });
    expect((await api().get("/api/v1/projects").set("Authorization", `Bearer ${expired}`)).status).toBe(401);
  });

  it("locks the account after repeated failed logins", async () => {
    const org = await createOrg();
    const { token } = await invitedUser(org, "lockme@example.com");
    await api().post("/api/v1/auth/accept-invitation").send({ token, password: PASSWORD });

    for (let i = 0; i < 5; i++) {
      await api().post("/api/v1/auth/login").send({ email: "lockme@example.com", password: "wrong-password-123" });
    }
    const locked = await api().post("/api/v1/auth/login").send({ email: "lockme@example.com", password: PASSWORD });
    expect(locked.status).toBe(423);
  });

  it("rotates refresh tokens and revokes sessions on logout", async () => {
    const org = await createOrg();
    const { token } = await invitedUser(org, "refresh@example.com");
    await api().post("/api/v1/auth/accept-invitation").send({ token, password: PASSWORD });
    const login = await api().post("/api/v1/auth/login").send({ email: "refresh@example.com", password: PASSWORD });

    const refreshed = await api().post("/api/v1/auth/refresh").send({ refreshToken: login.body.refreshToken });
    expect(refreshed.status).toBe(200);
    const replay = await api().post("/api/v1/auth/refresh").send({ refreshToken: login.body.refreshToken });
    expect(replay.status).toBe(401);

    const auth = `Bearer ${refreshed.body.accessToken}`;
    expect((await api().post("/api/v1/auth/logout").set("Authorization", auth)).status).toBe(204);
    expect((await api().get("/api/v1/auth/me").set("Authorization", auth)).status).toBe(401);
  });

  it("ends idle sessions after the timeout", async () => {
    const org = await createOrg();
    const user = await createUser(org);
    const auth = await tokenFor(user);
    await Session.updateMany({ userId: user._id }, { lastActivityAt: new Date(Date.now() - 31 * 60 * 1000) });
    const res = await api().get("/api/v1/auth/me").set("Authorization", auth);
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/timed out/);
  });

  it("blocks suspended users immediately", async () => {
    const org = await createOrg();
    const user = await createUser(org);
    const auth = await tokenFor(user);
    await User.updateOne({ _id: user._id }, { status: "suspended" });
    expect((await api().get("/api/v1/auth/me").set("Authorization", auth)).status).toBe(401);
  });

  it("resets passwords with single-use tokens and revokes sessions", async () => {
    const org = await createOrg();
    const { token } = await invitedUser(org, "reset@example.com");
    await api().post("/api/v1/auth/accept-invitation").send({ token, password: PASSWORD });
    const user = await User.findOne({ email: "reset@example.com" });
    const oldAuth = await tokenFor(user);

    const forgot = await api().post("/api/v1/auth/forgot-password").send({ email: "reset@example.com" });
    expect(forgot.status).toBe(200);
    const unknown = await api().post("/api/v1/auth/forgot-password").send({ email: "nobody@example.com" });
    expect(unknown.status).toBe(200);
    expect(await AuthToken.countDocuments({ userId: user!._id, purpose: "password_reset" })).toBe(1);

    const resetToken = await createUserToken(user!._id, "password_reset", 30);
    expect((await api().post("/api/v1/auth/reset-password").send({ token: resetToken, password: "a-brand-new-password" })).status).toBe(200);
    expect((await api().post("/api/v1/auth/reset-password").send({ token: resetToken, password: "another-new-password" })).status).toBe(400);
    expect((await api().get("/api/v1/auth/me").set("Authorization", oldAuth)).status).toBe(401);
    expect((await api().post("/api/v1/auth/login").send({ email: "reset@example.com", password: "a-brand-new-password" })).status).toBe(200);
  });

  it("requires TOTP enrolment for Project Managers and verifies codes", async () => {
    const org = await createOrg();
    const workspace = await createWorkspace(org);
    const project = await createProject(org, workspace);
    const { user, token } = await invitedUser(org, "pm.mfa@example.com");
    await bind(user, "PM", "project", project._id);
    await api().post("/api/v1/auth/accept-invitation").send({ token, password: PASSWORD });

    const login = await api().post("/api/v1/auth/login").send({ email: "pm.mfa@example.com", password: PASSWORD });
    expect(login.body.mfaSetupRequired).toBe(true);
    expect(login.body.accessToken).toBeUndefined();

    const setup = await api().post("/api/v1/auth/mfa/setup").send({ mfaToken: login.body.mfaToken });
    expect(setup.status).toBe(200);
    const enabled = await api().post("/api/v1/auth/mfa/enable").send({ mfaToken: login.body.mfaToken, code: generateSync({ secret: setup.body.secret }) });
    expect(enabled.status).toBe(200);
    expect(enabled.body.recoveryCodes).toHaveLength(8);
    expect(enabled.body.accessToken).toBeTruthy();

    const stored = await User.findById(user._id).select("+mfaSecret +mfaRecoveryCodes");
    expect(stored!.mfaSecret).not.toContain(setup.body.secret);
    expect(stored!.mfaRecoveryCodes).not.toContain(enabled.body.recoveryCodes[0]);

    const second = await api().post("/api/v1/auth/login").send({ email: "pm.mfa@example.com", password: PASSWORD });
    expect(second.body.mfaRequired).toBe(true);
    const bad = await api().post("/api/v1/auth/mfa/verify").send({ mfaToken: second.body.mfaToken, code: "000000" });
    expect(bad.status).toBe(401);
    const recovery = await api().post("/api/v1/auth/mfa/verify").send({ mfaToken: second.body.mfaToken, code: enabled.body.recoveryCodes[0] });
    expect(recovery.status).toBe(200);
    expect(recovery.body.accessToken).toBeTruthy();
  });

  it("reports SSO as not configured without credentials", async () => {
    const res = await api().get("/api/v1/auth/sso/google");
    expect(res.status).toBe(404);
  });
});
