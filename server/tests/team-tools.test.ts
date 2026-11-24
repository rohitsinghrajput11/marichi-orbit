import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent: { to: string; subject: string; body: string; replyTo?: string }[] = [];
vi.mock("../modules/notifications/mailer.js", () => ({
  emailDriver: () => "log",
  deliverEmail: async (to: string, subject: string, body = "", _a?: any, options: { replyTo?: string } = {}) => {
    sent.push({ to, subject, body, replyTo: options.replyTo });
    return "logged";
  },
}));
const pushes: any[] = [];
vi.mock("web-push", () => ({
  default: {
    setVapidDetails: () => {},
    sendNotification: async (sub: any, payload: string) => {
      if (sub.endpoint.includes("gone")) throw Object.assign(new Error("gone"), { statusCode: 410 });
      pushes.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
    },
  },
}));

process.env.INBOUND_EMAIL_DOMAIN = "reply.test";
process.env.INBOUND_EMAIL_SECRET = "s3cret-value";
process.env.VAPID_PUBLIC_KEY = "BPublicKeyForTests";
process.env.VAPID_PRIVATE_KEY = "privateKeyForTests";

const { Comment } = await import("../modules/comments/comment.model.js");
const { PushSubscription } = await import("../modules/push/push-subscription.model.js");
const { Team } = await import("../modules/teams/team.model.js");
const { WorkItem } = await import("../modules/work-items/work-item.model.js");
const { timeReminders } = await import("../modules/jobs/jobs.service.js");
const { Notification } = await import("../modules/notifications/notification.model.js");
const { api, bind, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } = await import("./helpers.js");

useTestDatabase();

let org: any, project: any, pm: any, dev: any, lead: any, task: any, pmAuth: string, devAuth: string;

beforeAll(async () => {
  org = await createOrg();
  const ws = await createWorkspace(org);
  project = await createProject(org, ws, { type: "product" });
  pm = await createUser(org);
  dev = await createUser(org, { capacityHoursPerWeek: 40 });
  lead = await createUser(org);
  await bind(pm, "PM", "project", project._id);
  await bind(dev, "TM", "project", project._id);
  await Team.create({ orgId: org._id, name: "Web", leadId: lead._id, memberIds: [dev._id, lead._id] });
  task = await WorkItem.create({ key: `${project.code}-1`, title: "Build login", type: "task", orgId: org._id, projectId: project._id, assigneeId: dev._id, status: "in_progress", dueDate: new Date("2030-03-05"), estimateHours: 40, watcherIds: [dev._id] });
  pmAuth = await tokenFor(pm);
  devAuth = await tokenFor(dev);
});

beforeEach(() => {
  sent.length = 0;
  pushes.length = 0;
});

describe("leave", () => {
  it("requests, approves and uses leave in reminders", async () => {
    const req = await api().post("/api/v1/leave").set("Authorization", devAuth).send({ from: "2030-01-07", to: "2030-01-11", type: "vacation", note: "Family trip" });
    expect(req.status).toBe(201);
    expect(req.body.days).toBe(5);
    expect(await Notification.countDocuments({ userId: lead._id, title: /requested 5 days/ })).toBe(1);
    expect((await api().post("/api/v1/leave").set("Authorization", devAuth).send({ from: "2030-01-10", to: "2030-01-12" })).status).toBe(409);
    expect((await api().post(`/api/v1/leave/${req.body._id}/decision`).set("Authorization", devAuth).send({ decision: "approved" })).status).toBe(403);
    expect((await api().post(`/api/v1/leave/${req.body._id}/decision`).set("Authorization", pmAuth).send({ decision: "approved" })).status).toBe(403);
    const ok = await api().post(`/api/v1/leave/${req.body._id}/decision`).set("Authorization", await tokenFor(lead)).send({ decision: "approved" });
    expect(ok.body.status).toBe("approved");

    const list = await api().get("/api/v1/leave?from=2030-01-01&to=2030-01-31").set("Authorization", pmAuth);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].note).toBeUndefined();

    await timeReminders(new Date("2030-01-09T09:00:00Z"));
    expect(await Notification.countDocuments({ userId: dev._id, title: /2030-01-08/ })).toBe(0);
  });
});

describe("calendar feed", () => {
  it("gives each user a private calendar link with tasks and leave", async () => {
    const created = await api().post("/api/v1/me/calendar").set("Authorization", devAuth);
    expect(created.status).toBe(201);
    const path = new URL(created.body.url).pathname;
    const ics = await api().get(path);
    expect(ics.status).toBe(200);
    expect(ics.headers["content-type"]).toContain("text/calendar");
    expect(ics.text).toContain("BEGIN:VCALENDAR");
    expect(ics.text).toContain(`SUMMARY:${project.code}-1 Build login`);
    expect(ics.text).toContain("DTSTART;VALUE=DATE:20300305");
    expect(ics.text).toContain("SUMMARY:Your leave");
    expect(ics.text.split("\r\n").every((l: string) => Buffer.byteLength(l) <= 75)).toBe(true);

    await api().post("/api/v1/me/calendar").set("Authorization", devAuth);
    expect((await api().get(path)).status).toBe(404);
  });
});

describe("email replies and push", () => {
  it("adds a comment when someone replies to a notification email", async () => {
    await api().post(`/api/v1/work-items/${task._id}/comments`).set("Authorization", pmAuth).send({ content: "Can you check the error states?", mentionIds: [dev._id.toString()] });
    const mail = sent.find((m) => m.to === dev.email)!;
    expect(mail.subject).toContain("mentioned you");
    expect(mail.body).toContain("Can you check the error states?");
    expect(mail.replyTo).toMatch(/^reply\+[a-z0-9]+@reply\.test$/i);

    const payload = { recipient: mail.replyTo, sender: `Dev <${dev.email}>`, "body-plain": "Yes, done today.\n\nOn Mon, PM wrote:\n> Can you check" };
    expect((await api().post("/api/v1/public/inbound-email").type("form").send(payload)).status).toBe(401);
    const spoof = await api().post("/api/v1/public/inbound-email").set("x-inbound-secret", "s3cret-value").type("form").send({ ...payload, sender: "evil@x.test" });
    expect(spoof.body.accepted).toBe(false);
    const ok = await api().post("/api/v1/public/inbound-email").set("x-inbound-secret", "s3cret-value").type("form").send(payload);
    expect(ok.body.accepted).toBe(true);
    const comment = await Comment.findById(ok.body.commentId).lean();
    expect(comment?.content).toBe("Yes, done today.");
    expect(comment?.authorId.toString()).toBe(dev._id.toString());
  });

  it("stores push subscriptions, sends pushes with notifications and drops dead ones", async () => {
    const config = await api().get("/api/v1/push/config").set("Authorization", devAuth);
    expect(config.body).toEqual({ enabled: true, publicKey: "BPublicKeyForTests" });
    const keys = { p256dh: "p256dh-key-value", auth: "auth-key-1" };
    expect((await api().post("/api/v1/push/subscribe").set("Authorization", devAuth).send({ endpoint: "https://push.example.com/live", keys })).status).toBe(200);
    await api().post("/api/v1/push/subscribe").set("Authorization", devAuth).send({ endpoint: "https://push.example.com/gone", keys });
    await api().post(`/api/v1/work-items/${task._id}/comments`).set("Authorization", pmAuth).send({ content: "Ping" });
    expect(pushes).toHaveLength(1);
    expect(pushes[0].payload.title).toContain("New comment");
    expect(pushes[0].payload.url).toContain(`/work-items/${task._id}`);
    expect(await PushSubscription.countDocuments({ userId: dev._id })).toBe(1);
    expect((await api().post("/api/v1/push/test").set("Authorization", devAuth)).body.sent).toBe(1);
  });
});

describe("workload with leave", () => {
  it("reduces weekly capacity on leave days", async () => {
    const { Leave } = await import("../modules/leave/leave.model.js");
    const now = new Date();
    const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7) + 7));
    await Leave.create({ orgId: org._id, userId: dev._id, from: monday, to: new Date(monday.getTime() + 2 * 86400000), status: "approved" });
    const res = await api().get("/api/v1/insights/workload?weeks=2").set("Authorization", pmAuth);
    const row = res.body.people.find((p: any) => p.userId === dev._id.toString());
    expect(row.weeks[0].capacity).toBe(40);
    expect(row.weeks[1].capacity).toBe(16);
    expect(row.weeks[1].leaveDays).toBe(3);
  });
});
