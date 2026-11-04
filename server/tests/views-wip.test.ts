import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { api, bind, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, ws: any, product: any, pm: any, tm: any, outsider: any, pmAuth: string, tmAuth: string, outsiderAuth: string;

beforeAll(async () => {
  org = await createOrg();
  ws = await createWorkspace(org);
  product = await createProject(org, ws, { type: "product" });
  pm = await createUser(org);
  tm = await createUser(org);
  outsider = await createUser(org);
  await bind(pm, "PM", "project", product._id);
  await bind(tm, "TM", "project", product._id);
  pmAuth = await tokenFor(pm);
  tmAuth = await tokenFor(tm);
  outsiderAuth = await tokenFor(outsider);
});

const create = (body: any, auth = pmAuth) => api().post(`/api/v1/projects/${product._id}/work-items`).set("Authorization", auth).send(body);
const list = (query: string, auth = pmAuth) => api().get(`/api/v1/projects/${product._id}/work-items?${query}`).set("Authorization", auth);

describe("saved views", () => {
  it("creates, shares, lists, updates and deletes views", async () => {
    const own = await api().post("/api/v1/saved-views").set("Authorization", pmAuth).send({ name: "Mine", projectId: product._id, filters: { status: "todo" }, sort: "priority" });
    expect(own.status).toBe(201);
    const shared = await api().post("/api/v1/saved-views").set("Authorization", pmAuth).send({ name: "Team", projectId: product._id, filters: {}, groupBy: "status", shared: true });
    expect(shared.status).toBe(201);

    const tmViews = await api().get(`/api/v1/saved-views?projectId=${product._id}`).set("Authorization", tmAuth);
    expect(tmViews.body.map((v: any) => v.name)).toEqual(["Team"]);
    expect((await api().get(`/api/v1/saved-views?projectId=${product._id}`).set("Authorization", outsiderAuth)).status).toBe(404);

    expect((await api().patch(`/api/v1/saved-views/${shared.body._id}`).set("Authorization", tmAuth).send({ name: "Hijack" })).status).toBe(404);
    const renamed = await api().patch(`/api/v1/saved-views/${own.body._id}`).set("Authorization", pmAuth).send({ name: "Renamed" });
    expect(renamed.body.name).toBe("Renamed");
    expect((await api().delete(`/api/v1/saved-views/${own.body._id}`).set("Authorization", pmAuth)).status).toBe(204);
    const after = await api().get(`/api/v1/saved-views?projectId=${product._id}`).set("Authorization", pmAuth);
    expect(after.body.map((v: any) => v.name)).toEqual(["Team"]);
  });
});

describe("list filters", () => {
  it("sorts by priority severity and filters items needing reassignment", async () => {
    for (const priority of ["low", "critical", "medium", "high"]) await create({ title: `P ${priority}`, priority, labels: ["sortcheck"] });
    const sorted = await list("label=sortcheck&sort=priority");
    expect(sorted.body.items.map((i: any) => i.priority)).toEqual(["critical", "high", "medium", "low"]);

    const flagged = await create({ title: "Orphaned" });
    const { WorkItem } = await import("../modules/work-items/work-item.model.js");
    await WorkItem.updateOne({ _id: flagged.body._id }, { needsReassignment: true });
    const res = await list("needsReassignment=true");
    expect(res.body.items.map((i: any) => i.title)).toEqual(["Orphaned"]);
  });
});

describe("wip limits", () => {
  it("rejects moves into a column at its limit", async () => {
    expect((await api().patch(`/api/v1/projects/${product._id}`).set("Authorization", tmAuth).send({ wipLimits: { in_progress: 1 } })).status).toBe(403);
    expect((await api().patch(`/api/v1/projects/${product._id}`).set("Authorization", pmAuth).send({ wipLimits: { in_progress: 1 } })).status).toBe(200);
    const a = await create({ title: "A", assigneeId: tm._id.toString() });
    const b = await create({ title: "B", assigneeId: tm._id.toString() });
    expect((await api().patch(`/api/v1/work-items/${a.body._id}`).set("Authorization", pmAuth).send({ status: "in_progress" })).status).toBe(200);
    const blocked = await api().patch(`/api/v1/work-items/${b.body._id}`).set("Authorization", pmAuth).send({ status: "in_progress" });
    expect(blocked.status).toBe(409);
    expect(blocked.body.message).toBe("WIP limit reached for in_progress");
  });
});

describe("xlsx import", () => {
  it("imports rows from the first sheet", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Tasks");
    sheet.addRow(["title", "priority"]);
    sheet.addRow(["From sheet", "high"]);
    sheet.addRow(["", "bad"]);
    const xlsx = Buffer.from(await workbook.xlsx.writeBuffer()).toString("base64");
    const res = await api().post(`/api/v1/projects/${product._id}/work-items/import`).set("Authorization", pmAuth).send({ xlsx, dryRun: false });
    expect(res.status).toBe(200);
    expect(res.body.results.map((r: any) => r.status)).toEqual(["created", "invalid"]);
  });
});
