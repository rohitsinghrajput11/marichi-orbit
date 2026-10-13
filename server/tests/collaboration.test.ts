import { beforeAll, describe, expect, it } from "vitest";
import { WorkItem } from "../modules/work-items/work-item.model.js";
import { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, project: any, pm: any, client: any, internalTask: any, sharedTask: any;

beforeAll(async () => {
  org = await createOrg();
  const ws = await createWorkspace(org);
  const acme = await createClient(org);
  project = await createProject(org, ws, { type: "service", clientId: acme._id });
  pm = await createUser(org);
  client = await createUser(org, { isExternal: true, clientId: acme._id });
  await bind(pm, "PM", "project", project._id);
  await bind(client, "CL", "project", project._id, { expiresAt: new Date(Date.now() + 30 * 86400000) });
  internalTask = await WorkItem.create({ key: `${project.code}-1`, title: "Secret pricing analysis", type: "task", orgId: org._id, projectId: project._id, dueDate: new Date(), estimateHours: 12 });
  sharedTask = await WorkItem.create({ key: `${project.code}-2`, title: "Public pricing page", type: "task", orgId: org._id, projectId: project._id, dueDate: new Date(), visibility: "shared" });
});

describe("attachments", () => {
  it("uploads, hides internal files from clients and blocks disallowed types", async () => {
    const pmAuth = await tokenFor(pm);
    const internal = await api().post("/api/v1/attachments").set("Authorization", pmAuth).field("projectId", project._id.toString()).field("workItemId", sharedTask._id.toString()).attach("file", Buffer.from("internal"), "notes.txt");
    expect(internal.status).toBe(201);
    expect(internal.body.storageKey).toBeUndefined();

    const shared = await api().post("/api/v1/attachments").set("Authorization", pmAuth).field("projectId", project._id.toString()).field("workItemId", sharedTask._id.toString()).field("visibility", "shared").attach("file", Buffer.from("public"), "spec.pdf");
    expect(shared.status).toBe(201);

    const exe = await api().post("/api/v1/attachments").set("Authorization", pmAuth).field("projectId", project._id.toString()).attach("file", Buffer.from("MZ"), "virus.exe");
    expect(exe.status).toBe(400);

    const clientAuth = await tokenFor(client);
    expect((await api().get(`/api/v1/attachments/${internal.body._id}/download`).set("Authorization", clientAuth)).status).toBe(404);
    const download = await api().get(`/api/v1/attachments/${shared.body._id}/download`).set("Authorization", clientAuth);
    expect(download.status).toBe(200);
    expect(download.headers["content-disposition"]).toContain("spec.pdf");

    const list = await api().get(`/api/v1/attachments?projectId=${project._id}&workItemId=${sharedTask._id}`).set("Authorization", clientAuth);
    expect(list.body.map((a: any) => a.fileName)).toEqual(["spec.pdf"]);
  });
});

describe("search, reports and exports", () => {
  it("filters global search by permissions", async () => {
    const pmRes = await api().get("/api/v1/search?q=pricing").set("Authorization", await tokenFor(pm));
    expect(pmRes.body.workItems).toHaveLength(2);
    const clientRes = await api().get("/api/v1/search?q=pricing").set("Authorization", await tokenFor(client));
    expect(clientRes.body.workItems.map((w: any) => w.title)).toEqual(["Public pricing page"]);
  });

  it("strips internal fields from client CSV exports", async () => {
    const pmCsv = await api().get(`/api/v1/reports/projects/${project._id}/work-items/export`).set("Authorization", await tokenFor(pm));
    expect(pmCsv.text).toContain("estimateHours");
    expect(pmCsv.text).toContain("Secret pricing analysis");
    const clientCsv = await api().get(`/api/v1/reports/projects/${project._id}/work-items/export`).set("Authorization", await tokenFor(client));
    expect(clientCsv.status).toBe(200);
    expect(clientCsv.text).not.toContain("estimateHours");
    expect(clientCsv.text).not.toContain("Secret pricing analysis");
  });

  it("builds role-based dashboards and project summaries from data", async () => {
    const dashboard = await api().get("/api/v1/reports/dashboard").set("Authorization", await tokenFor(client));
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.projects[0].progress.total).toBe(1);

    const summary = await api().get(`/api/v1/reports/projects/${project._id}/summary`).set("Authorization", await tokenFor(pm));
    expect(summary.body.progress.total).toBe(2);
    expect(summary.body.budget.hours.budget).toBe(100);
    expect((await api().get("/api/v1/reports/portfolio").set("Authorization", await tokenFor(pm))).status).toBe(403);
  });

  it("generates and publishes a weekly status report that clients see filtered", async () => {
    const pmAuth = await tokenFor(pm);
    const report = await api().post(`/api/v1/projects/${project._id}/status-reports`).set("Authorization", pmAuth);
    expect(report.status).toBe(201);
    await api().patch(`/api/v1/status-reports/${report.body._id}`).set("Authorization", pmAuth).send({ summary: "On track", visibility: "shared", publish: true });
    const clientList = await api().get(`/api/v1/projects/${project._id}/status-reports`).set("Authorization", await tokenFor(client));
    expect(clientList.body).toHaveLength(1);
    expect(clientList.body[0].snapshot.risks).toBeUndefined();
  });

  it("serves the OpenAPI document", async () => {
    const res = await api().get("/api/v1/openapi.json");
    expect(res.status).toBe(200);
    expect(res.body.paths["/api/v1/projects/{projectId}/work-items"].post.requestBody).toBeDefined();
  });
});
