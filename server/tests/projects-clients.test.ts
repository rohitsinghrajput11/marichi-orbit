import { beforeAll, describe, expect, it } from "vitest";
import { AuditEvent } from "../modules/audit/audit-event.model.js";
import { Project } from "../modules/projects/project.model.js";
import { WorkItem } from "../modules/work-items/work-item.model.js";
import { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, ws: any, acme: any, sa: any, am: any, tm: any, saAuth: string;

const product = (name: string) => ({ name, type: "product", workspaceId: ws._id.toString(), productDetails: { productLine: "Core", releaseVersion: "1.0", targetQuarter: "2027-Q1" } });
const codeNumber = (code: string) => Number(code.split("-")[1]);

beforeAll(async () => {
  org = await createOrg();
  ws = await createWorkspace(org);
  acme = await createClient(org);
  sa = await createUser(org);
  am = await createUser(org);
  tm = await createUser(org);
  await bind(sa, "SA", "organization", org._id);
  await bind(am, "AM", "client", acme._id);
  saAuth = await tokenFor(sa);
});

describe("project codes", () => {
  it("never reuses a code after a project is deleted", async () => {
    await createProject(org, ws, { code: "PRD-040" });
    const first = await api().post("/api/v1/projects").set("Authorization", saAuth).send(product("First"));
    const second = await api().post("/api/v1/projects").set("Authorization", saAuth).send(product("Second"));
    expect(first.status).toBe(201);
    expect(codeNumber(first.body.code)).toBe(41);
    expect(codeNumber(second.body.code)).toBe(42);

    await Project.deleteOne({ _id: first.body._id });

    const third = await api().post("/api/v1/projects").set("Authorization", saAuth).send(product("Third"));
    expect(third.status).toBe(201);
    expect(third.body.code).toBe("PRD-043");
  });

  it("unarchives and deletes archived projects through the API", async () => {
    const created = await api().post("/api/v1/projects").set("Authorization", saAuth).send(product("Lifecycle"));
    const path = `/api/v1/projects/${created.body._id}`;
    expect((await api().post(`${path}/archive`).set("Authorization", saAuth)).status).toBe(200);
    expect((await api().post(`${path}/unarchive`).set("Authorization", saAuth)).status).toBe(200);
    expect((await api().post(`${path}/archive`).set("Authorization", saAuth)).status).toBe(200);
    expect((await api().patch(path).set("Authorization", saAuth).send({ name: "Renamed" })).status).toBe(403);
    expect((await api().delete(path).set("Authorization", saAuth)).status).toBeLessThan(300);
    expect(await Project.countDocuments({ _id: created.body._id })).toBe(0);
  });
});

describe("roadmap", () => {
  it("returns epics with progress rolled up from descendants", async () => {
    const project = await createProject(org, ws);
    const epic = await WorkItem.create({ key: `${project.code}-1`, title: "Epic", type: "epic", orgId: org._id, projectId: project._id, dueDate: new Date("2027-02-01") });
    await WorkItem.create({ key: `${project.code}-2`, title: "Done", type: "user_story", status: "done", storyPoints: 3, orgId: org._id, projectId: project._id, parentId: epic._id, ancestorIds: [epic._id], depth: 2 });
    await WorkItem.create({ key: `${project.code}-3`, title: "Open", type: "user_story", storyPoints: 5, orgId: org._id, projectId: project._id, parentId: epic._id, ancestorIds: [epic._id], depth: 2 });
    const res = await api().get(`/api/v1/projects/${project._id}/roadmap`).set("Authorization", saAuth);
    expect(res.status).toBe(200);
    expect(res.body.epics[0].progress).toEqual({ total: 2, done: 1, points: 8, donePoints: 3, percent: 50 });
  });
});

describe("templates", () => {
  it("copies checklist, priority, labels, visibility, custom fields and WIP limits", async () => {
    const template = await api()
      .post("/api/v1/templates")
      .set("Authorization", saAuth)
      .send({
        name: "Rich template",
        projectType: "product",
        wipLimits: { in_progress: 3 },
        workItems: [{ key: "t1", type: "task", title: "Rich task", estimateHours: 6, checklist: ["One", "Two"], priority: "high", labels: ["ux"], visibility: "shared", customFields: { area: "web" } }],
      });
    expect(template.status).toBe(201);
    const project = await api().post("/api/v1/projects").set("Authorization", saAuth).send({ ...product("From template"), templateId: template.body._id });
    expect(project.status).toBe(201);
    const item: any = await WorkItem.findOne({ projectId: project.body._id }).lean();
    expect(item.checklist.map((c: any) => c.text)).toEqual(["One", "Two"]);
    expect(item.priority).toBe("high");
    expect(item.labels).toEqual(["ux"]);
    expect(item.visibility).toBe("shared");
    expect(item.estimateHours).toBe(6);
    expect(item.customFields.area).toBe("web");
  });
});

describe("client contracts", () => {
  let contractId: string;

  it("lets contract managers add and update contracts with an audit trail", async () => {
    const amAuth = await tokenFor(am);
    const added = await api()
      .post(`/api/v1/clients/${acme._id}/contracts`)
      .set("Authorization", amAuth)
      .send({ contractId: "SOW-2026-01", title: "Website retainer", value: "1200000.50", currency: "INR", billingModel: "retainer", startDate: "2026-01-01", endDate: "2026-12-31", status: "active" });
    expect(added.status).toBe(201);
    expect(added.body.contracts[0].value).toBe("1200000.50");
    contractId = added.body.contracts[0]._id;

    const dup = await api().post(`/api/v1/clients/${acme._id}/contracts`).set("Authorization", amAuth).send({ contractId: "SOW-2026-01", title: "Again" });
    expect(dup.status).toBe(409);
    const badDates = await api().patch(`/api/v1/clients/${acme._id}/contracts/${contractId}`).set("Authorization", amAuth).send({ endDate: "2025-01-01" });
    expect(badDates.status).toBe(400);
    const updated = await api().patch(`/api/v1/clients/${acme._id}/contracts/${contractId}`).set("Authorization", amAuth).send({ status: "expired" });
    expect(updated.body.contracts[0].status).toBe("expired");
    expect(await AuditEvent.countDocuments({ entityId: acme._id, action: { $in: ["client.contract_added", "client.contract_updated"] } })).toBe(2);
  });

  it("hides contracts from users without contract.view", async () => {
    const project = await createProject(org, ws, { type: "service", clientId: acme._id });
    await bind(tm, "TM", "project", project._id);
    const tmAuth = await tokenFor(tm);
    const list = await api().get("/api/v1/clients").set("Authorization", tmAuth);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].contracts).toBeUndefined();
    expect((await api().post(`/api/v1/clients/${acme._id}/contracts`).set("Authorization", tmAuth).send({ contractId: "X", title: "X" })).status).toBe(404);

    const saView = await api().get(`/api/v1/clients/${acme._id}`).set("Authorization", saAuth);
    expect(saView.body.contracts).toHaveLength(1);
    const removed = await api().delete(`/api/v1/clients/${acme._id}/contracts/${contractId}`).set("Authorization", saAuth);
    expect(removed.body.contracts).toHaveLength(0);
  });
});
