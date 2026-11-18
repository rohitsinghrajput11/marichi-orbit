import { createHash, randomBytes } from "node:crypto";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { User } from "../users/user.model.js";
import { AuthToken } from "./auth-token.model.js";
import { completeLogin, hashToken } from "./auth.service.js";

type Provider = "google" | "microsoft";

const APP_URL = () => process.env.APP_BASE_URL ?? "http://localhost:3000";
const CALLBACK_BASE = () => process.env.SSO_CALLBACK_BASE_URL ?? APP_URL();

function config(provider: string) {
  if (provider === "google") {
    const clientId = process.env.SSO_GOOGLE_CLIENT_ID;
    const clientSecret = process.env.SSO_GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) return null;
    return {
      clientId,
      clientSecret,
      authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      issuers: ["https://accounts.google.com", "accounts.google.com"],
    };
  }
  if (provider === "microsoft") {
    const tenant = process.env.SSO_MICROSOFT_TENANT_ID;
    const clientId = process.env.SSO_MICROSOFT_CLIENT_ID;
    const clientSecret = process.env.SSO_MICROSOFT_CLIENT_SECRET;
    if (!tenant || !clientId || !clientSecret) return null;
    return {
      clientId,
      clientSecret,
      authorizeUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
      tokenUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
      issuers: null,
      tenant,
    };
  }
  return null;
}

const redirectUri = (provider: string) => `${CALLBACK_BASE()}/api/v1/auth/sso/${provider}/callback`;
const random = () => randomBytes(32).toString("base64url");

export function enabledProviders() {
  return (["google", "microsoft"] as const).filter((p) => config(p));
}

export async function startSso(provider: string) {
  const cfg = config(provider);
  if (!cfg) throw new HttpError(404, `SSO provider '${provider}' is not configured`);
  const state = random();
  const nonce = random();
  const verifier = random();
  await AuthToken.create({
    purpose: "sso_state",
    tokenHash: hashToken(state),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    data: { provider, nonce, verifier },
  });
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    response_type: "code",
    redirect_uri: redirectUri(provider),
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${cfg.authorizeUrl}?${params}`;
}

function decodeIdToken(idToken: string) {
  const part = idToken.split(".")[1];
  if (!part) throw new HttpError(401, "Invalid ID token");
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, any>;
}

function checkClaims(provider: Provider, cfg: NonNullable<ReturnType<typeof config>>, claims: Record<string, any>, nonce: string) {
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audience.includes(cfg.clientId)) throw new HttpError(401, "ID token audience mismatch");
  if (claims.nonce !== nonce) throw new HttpError(401, "ID token nonce mismatch");
  if (!claims.exp || claims.exp * 1000 < Date.now()) throw new HttpError(401, "ID token expired");
  if (provider === "google") {
    if (!cfg.issuers!.includes(claims.iss)) throw new HttpError(401, "ID token issuer mismatch");
    if (claims.email_verified !== true && claims.email_verified !== "true") throw new HttpError(401, "Google email is not verified");
    return { email: String(claims.email ?? "").toLowerCase(), verified: true };
  }
  if (!/^https:\/\/login\.microsoftonline\.com\/[^/]+\/v2\.0$/.test(claims.iss)) throw new HttpError(401, "ID token issuer mismatch");
  const multiTenant = cfg.tenant === "common" || cfg.tenant === "organizations";
  if (!multiTenant && claims.tid !== cfg.tenant) throw new HttpError(401, "Microsoft tenant mismatch");
  const verified = !multiTenant || claims.xms_edov === true || claims.xms_edov === "true" || claims.xms_edov === 1;
  return { email: String(claims.email ?? claims.preferred_username ?? "").toLowerCase(), verified };
}

export async function handleCallback(provider: string, query: Record<string, any>) {
  const cfg = config(provider);
  if (!cfg) throw new HttpError(404, `SSO provider '${provider}' is not configured`);
  if (query.error) throw new HttpError(401, String(query.error_description ?? query.error));
  if (!query.state || !query.code) throw new HttpError(400, "Missing SSO state or code");

  const record = await AuthToken.findOneAndUpdate(
    { tokenHash: hashToken(String(query.state)), purpose: "sso_state", usedAt: null, expiresAt: { $gt: new Date() } },
    { usedAt: new Date() },
    { returnDocument: "after" }
  );
  if (!record || record.data?.provider !== provider) throw new HttpError(401, "SSO session expired. Please try again.");

  const response = await fetch(cfg.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: String(query.code),
      redirect_uri: redirectUri(provider),
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      code_verifier: record.data.verifier,
    }),
  });
  const tokens = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (!response.ok || !tokens.id_token) throw new HttpError(401, "SSO sign-in failed");

  const claims = decodeIdToken(tokens.id_token);
  const { email, verified } = checkClaims(provider as Provider, cfg, claims, record.data.nonce);
  if (!email) throw new HttpError(401, "Your account did not return an email address");

  const user = await User.findOne({ email });
  if (!user) throw new HttpError(403, "No Marichi Orbit account exists for this email. Ask your admin for an invitation.");
  if (user.status === "suspended" || user.status === "deactivated") throw new HttpError(403, "Account is not active");
  if (user.ssoSubject && (user.ssoProvider !== provider || user.ssoSubject !== String(claims.sub))) {
    throw new HttpError(403, "This account is linked to a different SSO identity");
  }
  if (!verified && (user.ssoProvider !== provider || user.ssoSubject !== String(claims.sub))) {
    throw new HttpError(403, "Microsoft did not confirm this email address is verified. Sign in with your password first or ask your admin to configure a tenant-specific Microsoft sign-in.");
  }

  if (!user.ssoSubject || user.status === "invited") {
    user.ssoProvider = provider as Provider;
    user.ssoSubject = String(claims.sub);
    if (user.status === "invited") {
      user.status = "active";
      if (claims.name && !user.name) user.name = claims.name;
      await recordAudit({ orgId: user.orgId, action: "user.invitation_accepted", entityType: "User", entityId: user._id, metadata: { via: provider } });
    }
    await user.save();
  }

  const code = random();
  await AuthToken.create({
    userId: user._id,
    purpose: "sso_login",
    tokenHash: hashToken(code),
    expiresAt: new Date(Date.now() + 2 * 60 * 1000),
    data: { provider },
  });
  return code;
}

export async function exchangeCode(code: string, ip?: string, userAgent?: string) {
  const record = await AuthToken.findOneAndUpdate(
    { tokenHash: hashToken(code), purpose: "sso_login", usedAt: null, expiresAt: { $gt: new Date() } },
    { usedAt: new Date() },
    { returnDocument: "after" }
  );
  if (!record) throw new HttpError(401, "SSO sign-in expired. Please try again.");
  const user = await User.findById(record.userId);
  if (!user || user.status !== "active") throw new HttpError(403, "Account is not active");
  return completeLogin(user, ip, userAgent, { sso: record.data?.provider });
}

export const loginRedirect = (params: Record<string, string>) => `${APP_URL()}/login?${new URLSearchParams(params)}`;
