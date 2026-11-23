import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Notification } from "../modules/notifications/notification.model.js";
import { notify } from "../modules/notifications/notification.service.js";
import { Organization } from "../modules/organizations/organization.model.js";
import { TimeLog } from "../modules/time-logs/time-log.model.js";
import { Timer } from "../modules/time-logs/timer.model.js";
import { WorkItem } from "../modules/work-items/work-item.model.js";
import { timeReminders } from "../modules/jobs/jobs.service.js";
import { api, bind, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, project: any, pm: any, dev: any, admin: any, pmAuth: string;

beforeAll(async () => {
  org = await createOrg();
  const ws = await createWorkspace(org);
  project = await createProject(org, ws, { type: "product" });
  pm = await createUser(org);
  dev = await createUser(org);
  admin = await createUser(org);
  await bind(pm, "PM", "project", project._id);
  await bind(dev, "TM", "project", project._id);
  await bind(admin, "SA", "organization", org._id);
  pmAuth = await tokenFor(pm);
});

afterEach(() => vi.unstubAllGlobals());

describe("recurring tasks", () => {
  it("creates the next occurrence when a repeating task is done, only once", async () => {
    const created = await api().post(`/api/v1/projects/${project._id}/work-items`).set("Authorization", pmAuth).send({ title: "Weekly report", type: "task", assigneeId: dev._id.toString(), dueDate: "2030-01-07", recurrence: { frequency: "weekly", interval: 1 } });
    expect(created.status).toBe(201);
    const id = created.body._id;
    await api().patch(`/api/v1/work-items/${id}`).set("Authorization", pmAuth).send({ status: "in_progress" });
    expect((await api().patch(`/api/v1/work-items/${id}`).set("Authorization", pmAuth).send({ status: "done" })).status).toBe(200);

    const next = await WorkItem.findOne({ projectId: project._id, title: "Weekly report", status: "todo" }).lean();
    expect(next?.dueDate?.toISOString().slice(0, 10)).toBe("2030-01-14");
    expect(next?.assigneeId?.toString()).toBe(dev._id.toString());
    expect(next?.recurrence?.frequency).toBe("weekly");

    await api().patch(`/api/v1/work-items/${id}`).set("Authorization", pmAuth).send({ status: "todo" });
    await api().patch(`/api/v1/work-items/${id}`).set("Authorization", pmAuth).send({ status: "done" });
    expect(await WorkItem.countDocuments({ projectId: project._id, title: "Weekly report" })).toBe(2);

    await api().patch(`/api/v1/work-items/${next!._id}`).set("Authorization", pmAuth).send({ recurrence: null });
    await api().patch(`/api/v1/work-items/${next!._id}`).set("Authorization", pmAuth).send({ status: "done" });
    expect(await WorkItem.countDocuments({ projectId: project._id, title: "Weekly report" })).toBe(2);
  });
});

describe("time reminders", () => {
  it("reminds about long-running timers and missing time on a working day", async () => {
    const task = await WorkItem.create({ key: `${project.code}-900`, title: "Busy", type: "task", orgId: org._id, projectId: project._id, assigneeId: dev._id, status: "in_progress" });
    await Timer.create({ userId: pm._id, workItemId: task._id, startedAt: new Date(Date.now() - 12 * 3600000) });
    const wednesday = new Date("2030-01-09T09:00:00Z");
    await timeReminders(wednesday);
    expect(await Notification.countDocuments({ userId: pm._id, title: /timer .* running/ })).toBe(1);
    expect(await Notification.countDocuments({ userId: dev._id, title: /haven't logged any time for 2030-01-08/ })).toBe(1);

    await TimeLog.create({ userId: dev._id, orgId: org._id, projectId: project._id, workItemId: task._id, hours: 4, date: new Date("2030-01-09T00:00:00Z") });
    await timeReminders(new Date("2030-01-10T09:00:00Z"));
    expect(await Notification.countDocuments({ userId: dev._id, title: /2030-01-09/ })).toBe(0);

    await timeReminders(new Date("2030-01-13T09:00:00Z"));
    expect(await Notification.countDocuments({ userId: dev._id, title: /2030-01-12/ })).toBe(0);
  });
});

describe("chat notifications", () => {
  it("stores webhooks safely, masks them and posts selected events", async () => {
    const auth = await tokenFor(admin);
    const bad = await api().patch("/api/v1/organizations/current").set("Authorization", auth).send({ chatNotifications: { slackWebhookUrl: "http://169.254.169.254/latest" } });
    expect(bad.status).toBe(400);

    const ok = await api().patch("/api/v1/organizations/current").set("Authorization", auth).send({ chatNotifications: { slackWebhookUrl: "https://hooks.slack.com/services/T000/B000/SECRETXYZ", events: ["health_alert"] } });
    expect(ok.status).toBe(200);
    expect(ok.body.chatNotifications.slackWebhookUrl).toBe("…RETXYZ");
    expect(JSON.stringify(ok.body)).not.toContain("SECRET");
    const view = await api().get("/api/v1/organizations/current").set("Authorization", auth);
    expect(view.body.chatNotifications.slackConfigured).toBe(true);

    const again = await api().patch("/api/v1/organizations/current").set("Authorization", auth).send({ chatNotifications: { slackWebhookUrl: view.body.chatNotifications.slackWebhookUrl, events: ["health_alert", "budget_threshold"] } });
    expect(again.status).toBe(200);
    expect((await Organization.findById(org._id).lean())?.chatNotifications?.slackWebhookUrl).toBe("https://hooks.slack.com/services/T000/B000/SECRETXYZ");

    const fetchMock = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await notify({ userIds: [pm._id], orgId: org._id, type: "health_alert", title: "PRD is off track", projectId: project._id });
    await notify({ userIds: [pm._id], orgId: org._id, type: "comment_added", title: "Not for chat" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as any;
    expect(url).toBe("https://hooks.slack.com/services/T000/B000/SECRETXYZ");
    expect(JSON.parse(init.body).text).toContain("PRD is off track");

    const test = await api().post("/api/v1/organizations/current/chat-test").set("Authorization", auth);
    expect(test.body).toEqual({ slack: "sent" });
    expect((await api().post("/api/v1/organizations/current/chat-test").set("Authorization", pmAuth)).status).toBe(403);
  });
});
