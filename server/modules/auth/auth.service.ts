import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from "node:crypto";
import { generateSecret, generateURI, verifySync } from "otplib";
import { JWT_SECRET } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { sendEmail } from "../notifications/notification.service.js";
import { Organization } from "../organizations/organization.model.js";
import { Client } from "../clients/client.model.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { Role } from "../roles/role.model.js";
import { User } from "../users/user.model.js";
import { AuthToken } from "./auth-token.model.js";
import { Session } from "./session.model.js";

const ACCESS_TOKEN_TTL = "15m";
const SESSION_HOURS = 12;
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const APP_URL = process.env.APP_BASE_URL ?? "http://localhost:3000";
const ENCRYPTION_KEY = createHash("sha256").update(process.env.MFA_ENCRYPTION_KEY ?? JWT_SECRET).digest();

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");
const otpCode = () => String(randomInt(100000, 1000000));
const otpHash = (userId: any, code: string) => hashToken(`${userId.toString()}:${code}`);
const DUMMY_HASH = bcrypt.hashSync(randomBytes(16).toString("hex"), 12);

function encrypt(text: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", ENCRYPTION_KEY, iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(".");
}

function decrypt(payload: string) {
  const [iv, tag, data] = payload.split(".");
  const decipher = createDecipheriv("aes-256-gcm", ENCRYPTION_KEY, Buffer.from(iv!, "base64"));
  decipher.setAuthTag(Buffer.from(tag!, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data!, "base64")), decipher.final()]).toString("utf8");
}

export function validatePassword(password: string) {
  if (password.length < 12) throw new HttpError(400, "Password must be at least 12 characters");
}

export async function createSession(user: any, ip?: string, userAgent?: string) {
  const org = await Organization.findById(user.orgId).lean();
  const refreshToken = newToken();
  const session = await Session.create({
    userId: user._id,
    refreshTokenHash: hashToken(refreshToken),
    idleTimeoutMinutes: org?.sessionIdleTimeoutMinutes ?? 30,
    expiresAt: new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000),
    ip,
    userAgent,
  });
  const accessToken = jwt.sign({ sub: user._id.toString(), sid: session._id.toString(), type: "access" }, JWT_SECRET, {
    expiresIn: ACCESS_TOKEN_TTL,
  });
  user.lastLoginAt = new Date();
  await User.updateOne({ _id: user._id }, { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null });
  return { accessToken, refreshToken, expiresIn: 900 };
}

async function requiresMfa(user: any) {
  const org = await Organization.findById(user.orgId).lean();
  const bindings = await RoleBinding.find({ userId: user._id, status: "active" }).populate("roleId").lean();
  const codes = bindings.map((b: any) => b.roleId?.baseRoleCode);
  return codes.some((code) => (org?.mfaRequiredRoles ?? []).includes(code));
}

async function createMfaToken(userId: any) {
  const token = newToken();
  await AuthToken.create({
    userId,
    purpose: "mfa_login",
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
  return token;
}

export async function login(email: string, password: string, ip?: string, userAgent?: string) {
  const user = await User.findOne({ email: email.toLowerCase() }).select("+password");
  if (!user || !user.password) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw new HttpError(401, "Invalid email or password");
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new HttpError(423, "Account locked due to failed login attempts. Try again later.");
  }

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    const updated = await User.findOneAndUpdate({ _id: user._id }, { $inc: { failedLoginCount: 1 } }, { returnDocument: "after" });
    if (updated && updated.failedLoginCount >= MAX_FAILED_LOGINS) {
      await User.updateOne({ _id: user._id }, { lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60 * 1000), failedLoginCount: 0 });
    }
    await recordAudit({ orgId: user.orgId, action: "auth.login_failed", entityType: "User", entityId: user._id, ...(ip ? { ip } : {}) });
    throw new HttpError(401, "Invalid email or password");
  }

  if (user.status !== "active") throw new HttpError(403, "Account is not active");
  return completeLogin(user, ip, userAgent);
}

const EMAILS_PER_HOUR = Number(process.env.AUTH_EMAILS_PER_HOUR ?? 5);

async function tooManyEmails(userId: any, purpose: "client_otp" | "password_reset") {
  const sent = await AuthToken.countDocuments({ userId, purpose, createdAt: { $gte: new Date(Date.now() - 60 * 60 * 1000) } });
  return sent >= EMAILS_PER_HOUR;
}

export async function requestClientOtp(email: string) {
  const normalizedEmail = email.toLowerCase();
  const generic = { message: "If the client account exists, a login code has been sent" };
  let user = await User.findOne({ email: normalizedEmail });
  if (user && (!user.isExternal || user.status !== "active")) return generic;
  if (!user) {
    let client = await Client.findOne({ email: normalizedEmail, status: "active" }).lean();
    if (!client) {
      client = await Client.findOne({ "contacts.email": normalizedEmail, status: "active" }).lean();
    }
    if (client) {
      const contactName = client.contacts?.find((c: any) => c.email?.toLowerCase() === normalizedEmail)?.name || client.name;
      const role = await Role.findOne({ baseRoleCode: "CL", isExternal: true, status: "active", $or: [{ orgId: null }, { orgId: client.orgId }] }).sort({ orgId: -1 }).lean();
      if (!role) throw new HttpError(422, "Client role is not configured");
      user = await User.create({ orgId: client.orgId, name: contactName, email: normalizedEmail, status: "active", isExternal: true, clientId: client._id, isClientAdmin: true });
      await RoleBinding.create({ orgId: client.orgId, userId: user._id, roleId: role._id, roleCode: role.code, scopeType: "client", scopeId: client._id });
    }
  }
  if (user && !(await tooManyEmails(user._id, "client_otp"))) {
    const code = otpCode();
    await AuthToken.updateMany({ userId: user._id, purpose: "client_otp", usedAt: null }, { usedAt: new Date() });
    await AuthToken.create({ userId: user._id, purpose: "client_otp", tokenHash: otpHash(user._id, code), expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
    const { sendEmail } = await import("../notifications/notification.service.js");
    await sendEmail(user.email, "Your Marichi Orbit login code", `Your one-time login code is ${code}. It expires in 10 minutes.`);
  }
  return generic;
}

export async function verifyClientOtp(email: string, code: string, ip?: string, userAgent?: string) {
  const user = await User.findOne({ email: email.toLowerCase(), isExternal: true, status: "active" });
  if (!user) throw new HttpError(401, "Invalid login code");
  const token = await AuthToken.findOneAndUpdate(
    { userId: user._id, purpose: "client_otp", usedAt: null, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
    { $inc: { attempts: 1 } },
    { sort: { createdAt: -1 }, returnDocument: "after" }
  );
  if (!token || token.tokenHash !== otpHash(user._id, code.trim())) throw new HttpError(401, "Invalid or expired login code");
  token.usedAt = new Date();
  await token.save();
  return completeLogin(user, ip, userAgent, { otp: true });
}

export async function completeLogin(user: any, ip?: string, userAgent?: string, metadata?: Record<string, unknown>) {
  if (user.mfaEnabled) {
    return { mfaRequired: true, mfaToken: await createMfaToken(user._id) };
  }
  if (await requiresMfa(user)) {
    return { mfaSetupRequired: true, mfaToken: await createMfaToken(user._id) };
  }

  await recordAudit({ orgId: user.orgId, action: "auth.login", entityType: "User", entityId: user._id, ...(metadata ? { metadata } : {}), ...(ip ? { ip } : {}) });
  return createSession(user, ip, userAgent);
}

async function consumeMfaToken(mfaToken: string, countAttempt = false) {
  const filter = { tokenHash: hashToken(mfaToken), purpose: "mfa_login" as const, usedAt: null, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } };
  const record = countAttempt
    ? await AuthToken.findOneAndUpdate(filter, { $inc: { attempts: 1 } }, { returnDocument: "after" })
    : await AuthToken.findOne(filter);
  if (!record) throw new HttpError(401, "MFA session expired");
  return record;
}

function checkTotp(secret: string, code: string) {
  if (!/^\d{6}$/.test(code)) return false;
  return verifySync({ secret, token: code, epochTolerance: 30 }).valid;
}

export async function verifyMfaLogin(mfaToken: string, code: string, ip?: string, userAgent?: string) {
  const record = await consumeMfaToken(mfaToken, true);
  const user = await User.findById(record.userId).select("+mfaSecret +mfaRecoveryCodes");
  if (!user || !user.mfaEnabled || !user.mfaSecret) throw new HttpError(401, "MFA not enabled");

  let valid = checkTotp(decrypt(user.mfaSecret), code);
  if (!valid) {
    const codeHash = hashToken(code.trim().toLowerCase());
    if (user.mfaRecoveryCodes?.includes(codeHash)) {
      user.mfaRecoveryCodes = user.mfaRecoveryCodes.filter((c) => c !== codeHash);
      await user.save();
      await recordAudit({ orgId: user.orgId, action: "auth.recovery_code_used", entityType: "User", entityId: user._id });
      valid = true;
    }
  }
  if (!valid) throw new HttpError(401, "Invalid code");

  record.usedAt = new Date();
  await record.save();
  await recordAudit({ orgId: user.orgId, action: "auth.login", entityType: "User", entityId: user._id, metadata: { mfa: true }, ...(ip ? { ip } : {}) });
  return createSession(user, ip, userAgent);
}

async function resolveMfaUser(userId?: string, mfaToken?: string, countAttempt = false) {
  if (userId) return User.findById(userId).select("+mfaSecret");
  if (!mfaToken) throw new HttpError(401, "Authentication required");
  const record = await consumeMfaToken(mfaToken, countAttempt);
  return User.findById(record.userId).select("+mfaSecret");
}

export async function setupMfa(userId?: string, mfaToken?: string) {
  const user = await resolveMfaUser(userId, mfaToken);
  if (!user) throw new HttpError(404, "User not found");
  if (user.mfaEnabled) throw new HttpError(409, "MFA is already enabled");
  const secret = generateSecret();
  user.mfaSecret = encrypt(secret);
  await user.save();
  return { secret, otpauthUrl: generateURI({ issuer: "Marichi Orbit", label: user.email, secret }) };
}

export async function enableMfa(code: string, userId?: string, mfaToken?: string, ip?: string, userAgent?: string) {
  const user = await resolveMfaUser(userId, mfaToken, !userId);
  if (!user || !user.mfaSecret) throw new HttpError(400, "Run MFA setup first");
  if (user.mfaEnabled) throw new HttpError(409, "MFA is already enabled");
  if (!checkTotp(decrypt(user.mfaSecret), code)) throw new HttpError(400, "Invalid code");

  const recoveryCodes = Array.from({ length: 8 }, () => randomBytes(5).toString("hex"));
  user.mfaEnabled = true;
  user.mfaRecoveryCodes = recoveryCodes.map((c) => hashToken(c));
  await user.save();
  await recordAudit({ orgId: user.orgId, action: "auth.mfa_enabled", entityType: "User", entityId: user._id });

  if (mfaToken) {
    await AuthToken.updateOne({ tokenHash: hashToken(mfaToken) }, { usedAt: new Date() });
    return { recoveryCodes, ...(await createSession(user, ip, userAgent)) };
  }
  return { recoveryCodes };
}

export async function disableMfa(userId: string, code: string) {
  const user = await User.findById(userId).select("+mfaSecret");
  if (!user || !user.mfaEnabled || !user.mfaSecret) throw new HttpError(400, "MFA is not enabled");
  if (!checkTotp(decrypt(user.mfaSecret), code)) throw new HttpError(400, "Invalid code");
  if (await requiresMfa(user)) throw new HttpError(403, "Your role requires two-factor authentication");
  await User.updateOne({ _id: user._id }, { mfaEnabled: false, $unset: { mfaSecret: 1, mfaRecoveryCodes: 1 } });
  await recordAudit({ orgId: user.orgId, action: "auth.mfa_disabled", entityType: "User", entityId: user._id });
}

export async function refresh(refreshToken: string) {
  const session = await Session.findOne({ refreshTokenHash: hashToken(refreshToken) });
  if (!session || session.revokedAt || session.expiresAt < new Date()) throw new HttpError(401, "Session expired");
  if (session.lastActivityAt < new Date(Date.now() - session.idleTimeoutMinutes * 60 * 1000)) {
    session.revokedAt = new Date();
    await session.save();
    throw new HttpError(401, "Session timed out");
  }
  const user = await User.findById(session.userId);
  if (!user || user.status !== "active") throw new HttpError(401, "Account is not active");

  const newRefreshToken = newToken();
  session.refreshTokenHash = hashToken(newRefreshToken);
  session.lastActivityAt = new Date();
  await session.save();
  const accessToken = jwt.sign({ sub: user._id.toString(), sid: session._id.toString(), type: "access" }, JWT_SECRET, {
    expiresIn: ACCESS_TOKEN_TTL,
  });
  return { accessToken, refreshToken: newRefreshToken, expiresIn: 900 };
}

export async function logout(sessionId: string) {
  await Session.updateOne({ _id: sessionId }, { revokedAt: new Date() });
}

export async function revokeAllSessions(userId: any) {
  await Session.updateMany({ userId, revokedAt: null }, { revokedAt: new Date() });
}

export async function createUserToken(userId: any, purpose: "invitation" | "password_reset", minutes: number) {
  const token = newToken();
  await AuthToken.create({ userId, purpose, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + minutes * 60 * 1000) });
  return token;
}

async function useToken(token: string, purpose: "invitation" | "password_reset") {
  const record = await AuthToken.findOneAndUpdate(
    { tokenHash: hashToken(token), purpose, usedAt: null, expiresAt: { $gt: new Date() } },
    { usedAt: new Date() },
    { returnDocument: "after" }
  );
  if (!record) throw new HttpError(400, "Invalid or expired token");
  return record;
}

export async function forgotPassword(email: string) {
  const user = await User.findOne({ email: email.toLowerCase(), status: "active" });
  if (!user || (await tooManyEmails(user._id, "password_reset"))) return;
  const token = await createUserToken(user._id, "password_reset", 30);
  await sendEmail(user.email, "Reset your Marichi Orbit password", `${APP_URL}/reset-password?token=${token}`);
  await recordAudit({ orgId: user.orgId, action: "auth.password_reset_requested", entityType: "User", entityId: user._id });
}

export async function resetPassword(token: string, password: string) {
  validatePassword(password);
  const record = await useToken(token, "password_reset");
  const user = await User.findById(record.userId);
  if (!user) throw new HttpError(400, "Invalid token");
  await User.updateOne({ _id: user._id }, { password: await bcrypt.hash(password, 12), failedLoginCount: 0, lockedUntil: null });
  await revokeAllSessions(user._id);
  await recordAudit({ orgId: user.orgId, action: "auth.password_reset", entityType: "User", entityId: user._id });
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string, keepSessionId?: string) {
  validatePassword(newPassword);
  const user = await User.findById(userId).select("+password");
  if (!user || !user.password || !(await bcrypt.compare(currentPassword, user.password))) {
    throw new HttpError(400, "Current password is incorrect");
  }
  user.password = await bcrypt.hash(newPassword, 12);
  await user.save();
  await Session.updateMany({ userId: user._id, revokedAt: null, ...(keepSessionId ? { _id: { $ne: keepSessionId } } : {}) }, { revokedAt: new Date() });
  await recordAudit({ orgId: user.orgId, action: "auth.password_changed", entityType: "User", entityId: user._id });
}

export async function acceptInvitation(token: string, password: string, name?: string) {
  validatePassword(password);
  const record = await useToken(token, "invitation");
  const user = await User.findById(record.userId);
  if (!user || user.status !== "invited") throw new HttpError(400, "Invitation is no longer valid");
  user.password = await bcrypt.hash(password, 12);
  user.status = "active";
  if (name) user.name = name;
  await user.save();
  await recordAudit({ orgId: user.orgId, action: "user.invitation_accepted", entityType: "User", entityId: user._id });
  return { email: user.email, mfaSetupRequired: await requiresMfa(user) };
}
