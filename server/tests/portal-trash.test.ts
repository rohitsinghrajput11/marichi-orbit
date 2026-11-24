import mongoose from "mongoose";
import { beforeAll, describe, expect, it } from "vitest";
import { Comment } from "../modules/comments/comment.model.js";
import { Invoice } from "../modules/invoices/invoice.model.js";
import { Project } from "../modules/projects/project.model.js";
import { WorkItem } from "../modules/work-items/work-item.model.js";
import { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, acme: any, other: any, project: any, pm: any, clientUser: any, pmAuth: string, clientAuth: string;

beforeAll(async () => {
  org = await createOrg();
  const ws = await createWorkspace(org);
  acme = await createClient(org);
  other = await createClient(org, "Other");
  pm = await createUser(org, { designation: "Project Manager" });
  project = await createProject(org, ws, { type: "service", clientId: acme._id, status: "active" });
  await Project.updateOne({ _id: project._id }, { projectManagerId: pm._id });
  clientUser = await createUser(org, { isExternal: true, clientId: acme._id, isClientAdmin: true });
  await bind(pm, "PM", "project", project._id);
  await bind(clientUser, "CL", "project", project._id, { expiresAt: new Date(Date.now() + 30 * 86400000) });
  pmAuth = await tokenFor(pm);
  clientAuth = await tokenFor(clientUser);

  const base = { orgId: org._id, projectId: project._id, dueDate: new Date() };
  await WorkItem.create({ ...base, key: `${project.code}-1`, title: "Shared done", type: "task", status: "done", visibility: "shared", completedAt: new Date() });
  await WorkItem.create({ ...base, key: `${project.code}-2`, title: "Secret internal", type: "task", status: "done", visibility: "internal", completedAt: new Date() });
  await WorkItem.create({ ...base, key: `${project.code}-3`, title: "Homepage design", type: "deliverable", status: "submitted_to_client", visibility: "shared" });
  const dec = (v: string) => mongoose.Types.Decimal128.fromString(v);
  const inv = { orgId: org._id, projectId: project._id, source: "milestones" as const, subtotal: dec("100.00"), taxAmount: dec("0.00"), total: dec("100.00"), issueDate: new Date(), dueDate: new Date(Date.now() - 86400000), createdBy: pm._id, lines: [] };
  await Invoice.create({ ...inv, number: "INV-T-1", clientId: acme._id, status: "sent" });
  await Invoice.create({ ...inv, number: "INV-T-2", clientId: acme._id, status: "draft" });
  await Invoice.create({ ...inv, number: "INV-T-3", clientId: other._id, status: "sent" });
});

describe("client portal home", () => {
  it("shows the client's projects, reviews, updates, invoices and contacts", async () => {
    const res = await api().get("/api/v1/portal/home").set("Authorization", clientAuth);
    expect(res.status).toBe(200);
    expect(res.body.projects[0].code).toBe(project.code);
    expect(res.body.awaitingReview.map((r: any) => r.title)).toEqual(["Homepage design"]);
    expect(res.body.recent.map((r: any) => r.title)).toContain("Shared done");
    expect(JSON.stringify(res.body)).not.toContain("Secret internal");
    expect(res.body.invoices.map((i: any) => i.number)).toEqual(["INV-T-1"]);
    expect(res.body.invoices[0].overdue).toBe(true);
    expect(res.body.contacts[0].email).toBe(pm.email);

    const pdf = await api().get(`/api/v1/portal/invoices/${res.body.invoices[0]._id}/pdf`).set("Authorization", clientAuth);
    expect(pdf.status).toBe(200);
    const draft = await Invoice.findOne({ number: "INV-T-2" }).lean();
    const foreign = await Invoice.findOne({ number: "INV-T-3" }).lean();
    expect((await api().get(`/api/v1/portal/invoices/${draft!._id}/pdf`).set("Authorization", clientAuth)).status).toBe(404);
    expect((await api().get(`/api/v1/portal/invoices/${foreign!._id}/pdf`).set("Authorization", clientAuth)).status).toBe(404);
    expect((await api().get("/api/v1/portal/home").set("Authorization", pmAuth)).status).toBe(403);
  });
});

describe("trash", () => {
  it("lists archived tasks and deleted comments and restores them", async () => {
    const task = await WorkItem.findOne({ projectId: project._id, title: "Shared done" }).lean();
    expect((await api().post(`/api/v1/work-items/${task!._id}/archive`).set("Authorization", pmAuth)).status).toBe(200);
    const comment = await api().post(`/api/v1/work-items/${task!._id}/comments`).set("Authorization", pmAuth).send({ content: "Oops, delete me" });
    await api().delete(`/api/v1/comments/${comment.body._id}`).set("Authorization", pmAuth);

    const trash = await api().get("/api/v1/trash").set("Authorization", pmAuth);
    expect(trash.status).toBe(200);
    expect(trash.body.workItems.map((w: any) => w.title)).toContain("Shared done");
    expect(trash.body.comments[0].text).toBe("Oops, delete me");
    expect(trash.body.comments[0].deletedBy).toBe(pm.name);

    expect((await api().post(`/api/v1/trash/comments/${comment.body._id}/restore`).set("Authorization", pmAuth)).status).toBe(200);
    expect((await Comment.findById(comment.body._id).lean())?.deletedAt).toBeUndefined();
    await api().post(`/api/v1/work-items/${task!._id}/restore`).set("Authorization", pmAuth);
    const after = await api().get("/api/v1/trash").set("Authorization", pmAuth);
    expect(after.body.workItems).toHaveLength(0);
    expect(after.body.comments).toHaveLength(0);
    expect((await api().get("/api/v1/trash").set("Authorization", clientAuth)).status).toBe(403);
  });
});
