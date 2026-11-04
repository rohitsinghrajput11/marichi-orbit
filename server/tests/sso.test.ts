import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Notification } from "../modules/notifications/notification.model.js";
import { notify } from "../modules/notifications/notification.service.js";
import { User } from "../modules/users/user.model.js";
import { api, createOrg, createUser, useTestDatabase } from "./helpers.js";

useTestDatabase();

const idToken = (claims: Record<string, unknown>) =>
  ["e30", Buffer.from(JSON.stringify(claims)).toString("base64url"), "sig"].join(".");

function mockTokenEndpoint(claims: (nonce: string) => Record<string, unknown>, nonce: () => string) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    new Response(JSON.stringify({ id_token: idToken(claims(nonce())) }), { status: 200, headers: { "Content-Type": "application/json" } })
  );
}

async function startGoogle() {
  const start = await api().get("/api/v1/auth/sso/google");
  expect(start.status).toBe(302);
  const url = new URL(start.headers.location!);
  return { state: url.searchParams.get("state")!, nonce: url.searchParams.get("nonce")!, url };
}

describe("single sign-on", () => {
  beforeEach(() => {
    process.env.SSO_GOOGLE_CLIENT_ID = "google-client";
    process.env.SSO_GOOGLE_CLIENT_SECRET = "google-secret";
  });

  afterEach(() => {
    delete process.env.SSO_GOOGLE_CLIENT_ID;
    delete process.env.SSO_GOOGLE_CLIENT_SECRET;
    vi.restoreAllMocks();
  });

  it("lists only configured providers", async () => {
    const res = await api().get("/api/v1/auth/sso/providers");
    expect(res.body.providers).toEqual(["google"]);
    expect((await api().get("/api/v1/auth/sso/microsoft")).status).toBe(404);
  });

  it("signs in an invited user with Google and activates the account", async () => {
    const org = await createOrg();
    const user = await createUser(org, { email: "sso.user@example.com", status: "invited" });
    const { state, nonce, url } = await startGoogle();
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");

    mockTokenEndpoint((n) => ({ iss: "https://accounts.google.com", aud: "google-client", sub: "g-123", email: "sso.user@example.com", email_verified: true, nonce: n, exp: Math.floor(Date.now() / 1000) + 300 }), () => nonce);
    const callback = await api().get(`/api/v1/auth/sso/google/callback?state=${state}&code=abc`);
    expect(callback.status).toBe(302);
    const code = new URL(callback.headers.location!).searchParams.get("sso");
    expect(code).toBeTruthy();

    const exchange = await api().post("/api/v1/auth/sso/exchange").send({ code });
    expect(exchange.status).toBe(200);
    expect(exchange.body.accessToken).toBeTruthy();
    expect((await api().post("/api/v1/auth/sso/exchange").send({ code })).status).toBe(401);

    const saved = await User.findById(user._id).lean();
    expect(saved?.status).toBe("active");
    expect(saved?.ssoSubject).toBe("g-123");
  });

  it("rejects a wrong nonce, reused state and unknown emails", async () => {
    const org = await createOrg();
    await createUser(org, { email: "known@example.com" });

    const first = await startGoogle();
    mockTokenEndpoint((n) => ({ iss: "https://accounts.google.com", aud: "google-client", sub: "g-1", email: "known@example.com", email_verified: true, nonce: n, exp: Math.floor(Date.now() / 1000) + 300 }), () => "wrong");
    const badNonce = await api().get(`/api/v1/auth/sso/google/callback?state=${first.state}&code=abc`);
    expect(new URL(badNonce.headers.location!).searchParams.get("ssoError")).toMatch(/nonce/);
    const reused = await api().get(`/api/v1/auth/sso/google/callback?state=${first.state}&code=abc`);
    expect(new URL(reused.headers.location!).searchParams.get("ssoError")).toMatch(/expired/);

    vi.restoreAllMocks();
    const second = await startGoogle();
    mockTokenEndpoint((n) => ({ iss: "https://accounts.google.com", aud: "google-client", sub: "g-2", email: "stranger@example.com", email_verified: true, nonce: n, exp: Math.floor(Date.now() / 1000) + 300 }), () => second.nonce);
    const unknown = await api().get(`/api/v1/auth/sso/google/callback?state=${second.state}&code=abc`);
    expect(new URL(unknown.headers.location!).searchParams.get("ssoError")).toMatch(/No Marichi Orbit account/);
  });
});

describe("email delivery", () => {
  it("records the email status on notifications and honours the opt-out", async () => {
    const org = await createOrg();
    const on = await createUser(org);
    const off = await createUser(org, { emailNotifications: false });
    await notify({ userIds: [on._id, off._id], orgId: org._id, type: "general", title: "Hello" });
    expect((await Notification.findOne({ userId: on._id }).lean())?.emailStatus).toBe("logged");
    expect((await Notification.findOne({ userId: off._id }).lean())?.emailStatus).toBe("not_sent");
  });
});
