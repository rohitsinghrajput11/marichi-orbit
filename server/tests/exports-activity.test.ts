import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { AuditEvent } from "../modules/audit/audit-event.model.js";
import { Comment } from "../modules/comments/comment.model.js";
import { Organization } from "../modules/organizations/organization.model.js";
import { WorkItemHistory } from "../modules/work-items/work-item-history.model.js";
import { WorkItem } from "../modules/work-items/work-item.model.js";
import { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, project: any, pm: any, client: any, internalTask: any, sharedTask: any, pmAuth: string, clientAuth: string;

const binary = (res: any, cb: (err: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on("data", (c: Buffer) => chunks.push(c));
  res.on("end", () => cb(null, Buffer.concat(chunks)));
};

async function sheetText(body: Buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(body as any);
  const rows: string[] = [];
  workbook.worksheets[0]!.eachRow((row) => rows.push(JSON.stringify(row.values)));
  return rows.join("\n");
}

beforeAll(async () => {
  org = await createOrg();
  await Organization.updateOne({ _id: org._id }, { customFields: [{ key: "risk_area", label: "Risk area", type: "text", entity: "work_item" }] });
  const ws = await createWorkspace(org);
  const acme = await createClient(org);
  project = await createProject(org, ws, { type: "service", clientId: acme._id });
  pm = await createUser(org);
  client = await createUser(org, { isExternal: true, clientId: acme._id });
  await bind(pm, "PM", "project", project._id);
  await bind(client, "CL", "project", project._id, { expiresAt: new Date(Date.now() + 30 * 86400000) });
  internalTask = await WorkItem.create({ key: `${project.code}-1`, title: "Secret pricing analysis", type: "task", orgId: org._id, projectId: project._id, estimateHours: 12, customFields: { risk_area: "Pricing" } });
  sharedTask = await WorkItem.create({ key: `${project.code}-2`, title: "Public pricing page", type: "task", orgId: org._id, projectId: project._id, visibility: "shared" });
  pmAuth = await tokenFor(pm);
  clientAuth = await tokenFor(client);
});

describe("export formats", () => {
  it("exports work items as xlsx with custom fields and hides restricted fields from clients", async () => {
    const pmRes = await api().get(`/api/v1/reports/projects/${project._id}/work-items/export?format=xlsx`).set("Authorization", pmAuth).buffer(true).parse(binary);
    expect(pmRes.status).toBe(200);
    expect(pmRes.headers["content-type"]).toContain("spreadsheetml");
    expect(pmRes.headers["content-disposition"]).toContain("work-items.xlsx");
    const pmText = await sheetText(pmRes.body);
    expect(pmText).toContain("estimateHours");
    expect(pmText).toContain("Risk area");
    expect(pmText).toContain("Pricing");

    const clientRes = await api().get(`/api/v1/reports/projects/${project._id}/work-items/export?format=xlsx`).set("Authorization", clientAuth).buffer(true).parse(binary);
    expect(clientRes.status).toBe(200);
    const clientText = await sheetText(clientRes.body);
    expect(clientText).not.toContain("estimateHours");
    expect(clientText).not.toContain("Risk area");
    expect(clientText).not.toContain("Secret pricing analysis");
    expect(clientText).toContain("Public pricing page");

    const audit = await AuditEvent.findOne({ actorId: pm._id, action: "data.exported", "metadata.format": "xlsx" }).lean();
    expect(audit?.metadata.kind).toBe("work_items");
  });

  it("exports pdf and rejects unknown formats", async () => {
    const res = await api().get(`/api/v1/reports/projects/${project._id}/work-items/export?format=pdf`).set("Authorization", pmAuth).buffer(true).parse(binary);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.body.length).toBeGreaterThan(500);
    expect(res.body.subarray(0, 4).toString()).toBe("%PDF");

    const myWork = await api().get("/api/v1/reports/my-work/export?format=pdf").set("Authorization", pmAuth).buffer(true).parse(binary);
    expect(myWork.status).toBe(200);
    expect(myWork.body.subarray(0, 4).toString()).toBe("%PDF");

    expect((await api().get(`/api/v1/reports/projects/${project._id}/work-items/export?format=docx`).set("Authorization", pmAuth)).status).toBe(400);
  });

  it("exports milestones and blocks financial export without budget access", async () => {
    const milestones = await api().get(`/api/v1/reports/projects/${project._id}/milestones/export`).set("Authorization", pmAuth);
    expect(milestones.status).toBe(200);
    expect(milestones.text).toContain("completion");
    const financials = await api().get(`/api/v1/reports/projects/${project._id}/financials/export?format=xlsx`).set("Authorization", clientAuth);
    expect(financials.status).toBe(403);
  });
});

describe("attachment versions", () => {
  it("versions files with the same name and keeps every version downloadable", async () => {
    const first = await api().post("/api/v1/attachments").set("Authorization", pmAuth).field("projectId", project._id.toString()).attach("file", Buffer.from("v1"), "plan.txt");
    const second = await api().post("/api/v1/attachments").set("Authorization", pmAuth).field("projectId", project._id.toString()).attach("file", Buffer.from("v2"), "plan.txt");
    expect(second.body.version).toBe(2);
    const third = await api().post(`/api/v1/attachments/${first.body._id}/versions`).set("Authorization", pmAuth).attach("file", Buffer.from("v3"), "plan-final.txt");
    expect(third.status).toBe(201);
    expect(third.body.version).toBe(3);

    const list = await api().get(`/api/v1/attachments?projectId=${project._id}`).set("Authorization", pmAuth);
    const plans = list.body.filter((a: any) => a.versionGroupId === first.body.versionGroupId);
    expect(plans).toHaveLength(1);
    expect(plans[0]._id).toBe(third.body._id);
    expect(plans[0].versionCount).toBe(3);

    const versions = await api().get(`/api/v1/attachments/${third.body._id}/versions`).set("Authorization", pmAuth);
    expect(versions.body.map((v: any) => v.version)).toEqual([3, 2, 1]);
    const old = await api().get(`/api/v1/attachments/${first.body._id}/download`).set("Authorization", pmAuth).buffer(true).parse(binary);
    expect(old.status).toBe(200);
    expect(old.body.toString()).toBe("v1");

    await api().delete(`/api/v1/attachments/${third.body._id}`).set("Authorization", pmAuth);
    const after = await api().get(`/api/v1/attachments?projectId=${project._id}`).set("Authorization", pmAuth);
    expect(after.body.find((a: any) => a.versionGroupId === first.body.versionGroupId)?._id).toBe(second.body._id);
  });
});

describe("project activity", () => {
  it("merges history, comments and audit events and hides internal items from clients", async () => {
    await WorkItemHistory.create({ workItemId: internalTask._id, projectId: project._id, actorId: pm._id, changes: [{ field: "status", oldValue: "todo", newValue: "in_progress" }] });
    await Comment.create({ content: "Internal margin note", orgId: org._id, projectId: project._id, workItemId: internalTask._id, authorId: pm._id });
    await Comment.create({ content: "Internal note on shared task", orgId: org._id, projectId: project._id, workItemId: sharedTask._id, authorId: pm._id });
    await Comment.create({ content: "Looks good to the client", orgId: org._id, projectId: project._id, workItemId: sharedTask._id, authorId: pm._id, visibility: "shared" });

    const pmRes = await api().get(`/api/v1/projects/${project._id}/activity?limit=50`).set("Authorization", pmAuth);
    expect(pmRes.status).toBe(200);
    const kinds = new Set(pmRes.body.items.map((i: any) => i.kind));
    expect(kinds).toEqual(new Set(["change", "comment", "event"]));
    expect(pmRes.body.items.some((i: any) => i.content === "Internal margin note")).toBe(true);

    const clientRes = await api().get(`/api/v1/projects/${project._id}/activity?limit=50`).set("Authorization", clientAuth);
    expect(clientRes.status).toBe(200);
    expect(clientRes.body.items.map((i: any) => i.content)).toEqual(["Looks good to the client"]);
    expect(clientRes.body.total).toBe(1);

    const paged = await api().get(`/api/v1/projects/${project._id}/activity?limit=2&page=1`).set("Authorization", pmAuth);
    expect(paged.body.items).toHaveLength(2);
    expect(new Date(paged.body.items[0].at).getTime()).toBeGreaterThanOrEqual(new Date(paged.body.items[1].at).getTime());
  });
});

describe("role dashboards", () => {
  it("returns member and pm sections internally and acceptance queue for clients", async () => {
    await WorkItem.create({ key: `${project.code}-3`, title: "Handover pack", type: "deliverable", orgId: org._id, projectId: project._id, visibility: "shared", status: "submitted_to_client" });
    const pmRes = await api().get("/api/v1/reports/dashboard").set("Authorization", pmAuth);
    expect(pmRes.status).toBe(200);
    expect(pmRes.body.member.timeThisWeek.total).toBe(0);
    const clientRes = await api().get("/api/v1/reports/dashboard").set("Authorization", clientAuth);
    expect(clientRes.body.member).toBeUndefined();
    expect(clientRes.body.awaitingAcceptance.map((d: any) => d.title)).toEqual(["Handover pack"]);
  });
});
