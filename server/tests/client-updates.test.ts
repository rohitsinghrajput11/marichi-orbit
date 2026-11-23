import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent: { to: string; subject: string; body: string }[] = [];
vi.mock("../modules/notifications/mailer.js", () => ({
  emailDriver: () => "log",
  deliverEmail: async (to: string, subject: string, body = "") => {
    sent.push({ to, subject, body });
    return "logged";
  },
}));

const { Feedback } = await import("../modules/client-updates/feedback.model.js");
const { weeklyClientReports } = await import("../modules/client-updates/client-email.service.js");
const { Project } = await import("../modules/projects/project.model.js");
const { WorkItem } = await import("../modules/work-items/work-item.model.js");
const { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } = await import("./helpers.js");

useTestDatabase();

let org: any, project: any, pm: any, clientAdmin: any, clientViaScope: any, pmAuth: string;

beforeAll(async () => {
  org = await createOrg();
  const ws = await createWorkspace(org);
  const acme = await createClient(org);
  pm = await createUser(org);
  project = await createProject(org, ws, { type: "service", clientId: acme._id, status: "active" });
  await Project.updateOne({ _id: project._id }, { projectManagerId: pm._id });
  clientAdmin = await createUser(org, { isExternal: true, clientId: acme._id, isClientAdmin: true });
  clientViaScope = await createUser(org, { isExternal: true, clientId: acme._id });
  await bind(pm, "PM", "project", project._id);
  await bind(clientAdmin, "CL", "project", project._id, { expiresAt: new Date(Date.now() + 30 * 86400000) });
  await bind(clientViaScope, "CL", "client", acme._id, { expiresAt: new Date(Date.now() + 30 * 86400000) });
  pmAuth = await tokenFor(pm);
});

beforeEach(() => {
  sent.length = 0;
});

const tokenIn = (body: string, path: string) => body.match(new RegExp(`/${path}\\?token=([\\w-]+)`))?.[1];

async function submitDeliverable(title: string, milestoneId?: string) {
  const d = await api().post(`/api/v1/projects/${project._id}/work-items`).set("Authorization", pmAuth).send({ title, type: "deliverable", dueDate: "2026-12-30", assigneeId: pm._id.toString(), milestoneId });
  await api().patch(`/api/v1/work-items/${d.body._id}`).set("Authorization", pmAuth).send({ status: "in_progress" });
  expect((await api().post(`/api/v1/deliverables/${d.body._id}/submit`).set("Authorization", pmAuth).send({ note: "Have a look" })).status).toBe(201);
  return d.body._id as string;
}

describe("client updates", () => {
  it("lets the client approve a deliverable from the email link without logging in", async () => {
    const milestone = await api().post(`/api/v1/projects/${project._id}/milestones`).set("Authorization", pmAuth).send({ name: "Design", dueDate: "2026-12-31" });
    const id = await submitDeliverable("Homepage design", milestone.body._id);
    const mail = sent.find((m) => m.to === clientAdmin.email)!;
    expect(sent.filter((m) => m.to === clientAdmin.email)).toHaveLength(1);
    expect(sent.some((m) => m.to === clientViaScope.email)).toBe(true);
    const token = tokenIn(mail.body, "review")!;

    const view = await api().get(`/api/v1/public/review/${token}`);
    expect(view.status).toBe(200);
    expect(view.body.deliverable.title).toBe("Homepage design");
    expect(view.body.note).toBe("Have a look");
    expect(view.body.pending).toBe(true);

    expect((await api().post(`/api/v1/public/review/${token}`).send({ decision: "rejected" })).status).toBe(400);
    sent.length = 0;
    const decided = await api().post(`/api/v1/public/review/${token}`).send({ decision: "accepted" });
    expect(decided.status).toBe(200);
    expect((await WorkItem.findById(id).lean())?.status).toBe("accepted");
    expect((await api().post(`/api/v1/public/review/${token}`).send({ decision: "accepted" })).status).toBe(409);
    expect((await api().get(`/api/v1/public/review/${token}`)).body.pending).toBe(false);

    const feedbackMail = sent.find((m) => m.to === clientAdmin.email && m.subject.startsWith("How did we do"));
    expect(feedbackMail).toBeTruthy();
    const ftoken = tokenIn(feedbackMail!.body, "feedback")!;
    expect((await api().get(`/api/v1/public/feedback/${ftoken}`)).body.milestone).toBe("Design");
    expect((await api().post(`/api/v1/public/feedback/${ftoken}`).send({ rating: 9 })).status).toBe(400);
    expect((await api().post(`/api/v1/public/feedback/${ftoken}`).send({ rating: 4, comment: "Great work" })).status).toBe(201);
    expect((await api().post(`/api/v1/public/feedback/${ftoken}`).send({ rating: 5 })).status).toBe(409);
    const list = await api().get(`/api/v1/projects/${project._id}/feedback`).set("Authorization", pmAuth);
    expect(list.body.average).toBe(4);
    expect(list.body.items[0].comment).toBe("Great work");
    expect(await Feedback.countDocuments({ projectId: project._id })).toBe(1);
  });

  it("rejects bad or reused links", async () => {
    expect((await api().get("/api/v1/public/review/not-a-real-token")).status).toBe(404);
    expect((await api().get("/api/v1/public/feedback/not-a-real-token")).status).toBe(404);
  });

  it("sends weekly client reports with only shared work, and can be turned off", async () => {
    await WorkItem.create({ key: `${project.code}-90`, title: "Shared done", type: "task", orgId: org._id, projectId: project._id, status: "done", visibility: "shared", completedAt: new Date() });
    await WorkItem.create({ key: `${project.code}-91`, title: "Secret internal", type: "task", orgId: org._id, projectId: project._id, status: "done", visibility: "internal", completedAt: new Date() });

    const preview = await api().get(`/api/v1/projects/${project._id}/client-report`).set("Authorization", pmAuth);
    expect(preview.status).toBe(200);
    expect(preview.body.body).toContain("Shared done");
    expect(preview.body.body).not.toContain("Secret internal");

    expect(await weeklyClientReports()).toBe(2);
    expect(sent.map((m) => m.to).sort()).toEqual([clientAdmin.email, clientViaScope.email].sort());

    await api().patch(`/api/v1/projects/${project._id}`).set("Authorization", pmAuth).send({ clientReports: false });
    sent.length = 0;
    expect(await weeklyClientReports()).toBe(0);
    const now = await api().post(`/api/v1/projects/${project._id}/client-report/send`).set("Authorization", pmAuth);
    expect(now.body.sent).toBe(2);
    expect((await api().post(`/api/v1/projects/${project._id}/client-report/send`).set("Authorization", await tokenFor(clientAdmin))).status).toBeGreaterThanOrEqual(403);
  });
});
