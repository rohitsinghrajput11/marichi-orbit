import mongoose from "mongoose";
import { beforeAll, describe, expect, it } from "vitest";
import { ChangeRequest } from "../modules/change-requests/change-request.model.js";
import { Role } from "../modules/roles/role.model.js";
import { RoleBinding } from "../modules/roles/role-binding.model.js";
import { WorkItem } from "../modules/work-items/work-item.model.js";
import { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let seq = 0;
async function item(project: any, overrides: Record<string, any> = {}) {
  seq += 1;
  return WorkItem.create({
    key: `${project.code}-${seq}`,
    title: `Item ${seq}`,
    type: "task",
    status: "todo",
    orgId: project.orgId,
    projectId: project._id,
    dueDate: new Date(Date.now() + 7 * 86400000),
    ...overrides,
  });
}

describe("scope inheritance and restrictions", () => {
  let org: any, ws: any, otherWs: any, p1: any, p2: any, other: any, restricted: any;

  beforeAll(async () => {
    org = await createOrg();
    ws = await createWorkspace(org);
    otherWs = await createWorkspace(org);
    p1 = await createProject(org, ws);
    p2 = await createProject(org, ws);
    other = await createProject(org, otherWs);
    restricted = await createProject(org, ws, { restricted: true });
  });

  it("workspace bindings apply to every project in the workspace but not others", async () => {
    const pg = await createUser(org);
    await bind(pg, "PG", "workspace", ws._id);
    const auth = await tokenFor(pg);
    const list = await api().get("/api/v1/projects").set("Authorization", auth);
    const codes = list.body.items.map((p: any) => p.code);
    expect(codes).toContain(p1.code);
    expect(codes).toContain(p2.code);
    expect(codes).not.toContain(other.code);
    expect((await api().get(`/api/v1/projects/${other._id}`).set("Authorization", auth)).status).toBe(404);
  });

  it("project bindings never grant the workspace or sibling projects", async () => {
    const pm = await createUser(org);
    await bind(pm, "PM", "project", p1._id);
    const auth = await tokenFor(pm);
    expect((await api().get(`/api/v1/projects/${p1._id}`).set("Authorization", auth)).status).toBe(200);
    expect((await api().get(`/api/v1/projects/${p2._id}`).set("Authorization", auth)).status).toBe(404);
    expect((await api().get(`/api/v1/workspaces/${ws._id}`).set("Authorization", auth)).status).toBe(404);
  });

  it("restricted projects block inherited access until a direct binding exists (scenario 8)", async () => {
    const pg = await createUser(org);
    await bind(pg, "PG", "workspace", ws._id);
    const auth = await tokenFor(pg);
    expect((await api().get(`/api/v1/projects/${restricted._id}`).set("Authorization", auth)).status).toBe(404);

    await bind(pg, "TM", "project", restricted._id);
    expect((await api().get(`/api/v1/projects/${restricted._id}`).set("Authorization", await tokenFor(pg))).status).toBe(200);
  });

  it("Super Admin keeps access to restricted projects", async () => {
    const sa = await createUser(org);
    await bind(sa, "SA", "organization", org._id);
    expect((await api().get(`/api/v1/projects/${restricted._id}`).set("Authorization", await tokenFor(sa))).status).toBe(200);
  });

  it("expired bindings grant nothing", async () => {
    const user = await createUser(org);
    await bind(user, "TM", "project", p1._id, { expiresAt: new Date(Date.now() - 1000) });
    expect((await api().get(`/api/v1/projects/${p1._id}`).set("Authorization", await tokenFor(user))).status).toBe(404);
  });

  it("users of another organization cannot reach any resource", async () => {
    const orgB = await createOrg("Other Co");
    const outsider = await createUser(orgB);
    await bind(outsider, "SA", "organization", orgB._id);
    const auth = await tokenFor(outsider);
    expect((await api().get(`/api/v1/projects/${p1._id}`).set("Authorization", auth)).status).toBe(404);
    const task = await item(p1);
    expect((await api().get(`/api/v1/work-items/${task._id}`).set("Authorization", auth)).status).toBe(404);
    const list = await api().get("/api/v1/projects").set("Authorization", auth);
    expect(list.body.items.map((p: any) => p.code)).not.toContain(p1.code);
  });
});

describe("first workspace bootstrap", () => {
  it("lets an unassigned internal user create the first workspace and becomes its owner", async () => {
    const org = await createOrg("Fresh account");
    const user = await createUser(org);
    const auth = await tokenFor(user);

    const response = await api().post("/api/v1/workspaces").set("Authorization", auth).send({ name: "First workspace", type: "business_unit" });

    expect(response.status).toBe(201);
    expect(response.body.name).toBe("First workspace");
    const binding = await RoleBinding.findOne({ orgId: org._id, userId: user._id, roleCode: "SA", status: "active" }).lean();
    expect(binding?.scopeType).toBe("organization");
  });
});

describe("worked scenarios (PRD B18)", () => {
  let org: any, ws: any, acme: any, globex: any, product: any, service: any, otherService: any;
  let anita: any, colleague: any, karan: any, pg: any, client: any, clientAdmin: any, contractor: any, executive: any, am: any;

  beforeAll(async () => {
    org = await createOrg();
    ws = await createWorkspace(org);
    acme = await createClient(org, "Acme");
    globex = await createClient(org, "Globex");
    product = await createProject(org, ws, { type: "product" });
    service = await createProject(org, ws, { type: "service", clientId: acme._id });
    otherService = await createProject(org, ws, { type: "service", clientId: globex._id });

    anita = await createUser(org, { name: "Anita" });
    colleague = await createUser(org, { name: "Colleague" });
    karan = await createUser(org, { name: "Karan" });
    pg = await createUser(org, { name: "Ravi" });
    client = await createUser(org, { isExternal: true, clientId: acme._id });
    clientAdmin = await createUser(org, { isExternal: true, clientId: acme._id, isClientAdmin: true });
    contractor = await createUser(org, { isExternal: true });
    executive = await createUser(org);
    am = await createUser(org);

    await bind(anita, "TM", "project", product._id);
    await bind(colleague, "TM", "project", product._id);
    await bind(karan, "PM", "project", service._id);
    await bind(pg, "PG", "workspace", ws._id);
    await bind(client, "CL", "project", service._id, { expiresAt: new Date(Date.now() + 86400000 * 30) });
    await bind(clientAdmin, "CL", "project", service._id, { expiresAt: new Date(Date.now() + 86400000 * 30) });
    await bind(contractor, "CT", "project", service._id, { expiresAt: new Date(Date.now() + 86400000 * 30) });
    await bind(executive, "EX", "organization", org._id);
    await bind(am, "AM", "client", acme._id);
  });

  it("1-2: a Team Member edits only their own tasks", async () => {
    const theirs = await item(product, { assigneeId: colleague._id, createdBy: colleague._id });
    const mine = await item(product, { assigneeId: anita._id });
    const auth = await tokenFor(anita);
    expect((await api().patch(`/api/v1/work-items/${theirs._id}`).set("Authorization", auth).send({ title: "x" })).status).toBe(403);
    expect((await api().patch(`/api/v1/work-items/${mine._id}`).set("Authorization", auth).send({ title: "Updated" })).status).toBe(200);
  });

  it("3: the PM sees budget hours and burn but no money fields", async () => {
    const res = await api().get(`/api/v1/projects/${service._id}`).set("Authorization", await tokenFor(karan));
    expect(res.status).toBe(200);
    expect(res.body.serviceDetails.budgetHours).toBe(100);
    expect(res.body.serviceDetails.contractValue).toBeUndefined();
    expect(res.body.serviceDetails.budgetAmount).toBeUndefined();

    const budget = await api().get(`/api/v1/projects/${service._id}/budget`).set("Authorization", await tokenFor(karan));
    expect(budget.status).toBe(200);
    expect(budget.body.hours).toBeDefined();
    expect(budget.body.money).toBeUndefined();
    expect(budget.body.margin).toBeUndefined();

    const exec = await api().get(`/api/v1/projects/${service._id}`).set("Authorization", await tokenFor(executive));
    expect(exec.body.serviceDetails.contractValue).toBe("1000000");
  });

  it("5: a client cannot see internal tasks; shared tasks are visible", async () => {
    const internal = await item(service, { visibility: "internal" });
    const shared = await item(service, { visibility: "shared" });
    const auth = await tokenFor(client);
    expect((await api().get(`/api/v1/work-items/${internal._id}`).set("Authorization", auth)).status).toBe(404);
    expect((await api().get(`/api/v1/work-items/${shared._id}`).set("Authorization", auth)).status).toBe(200);
    const list = await api().get(`/api/v1/projects/${service._id}/work-items`).set("Authorization", auth);
    const ids = list.body.items.map((i: any) => i._id);
    expect(ids).toContain(shared._id.toString());
    expect(ids).not.toContain(internal._id.toString());
    expect(list.body.items.every((i: any) => i.estimateHours === undefined)).toBe(true);
  });

  it("clients never see another client's projects", async () => {
    const auth = await tokenFor(client);
    expect((await api().get(`/api/v1/projects/${otherService._id}`).set("Authorization", auth)).status).toBe(404);
    expect((await api().get(`/api/v1/clients/${globex._id}`).set("Authorization", auth)).status).toBe(404);
    expect((await api().get("/api/v1/users").set("Authorization", auth)).status).toBe(403);
  });

  it("clients cannot read internal comments", async () => {
    const shared = await item(service, { visibility: "shared" });
    const pmAuth = await tokenFor(karan);
    await api().post(`/api/v1/work-items/${shared._id}/comments`).set("Authorization", pmAuth).send({ content: "internal note" });
    await api().post(`/api/v1/work-items/${shared._id}/comments`).set("Authorization", pmAuth).send({ content: "hello client", visibility: "shared" });
    const res = await api().get(`/api/v1/work-items/${shared._id}/comments`).set("Authorization", await tokenFor(client));
    expect(res.body.map((c: any) => c.content)).toEqual(["hello client"]);
  });

  it("7: a contractor sees only assigned tasks and the project as name and code", async () => {
    const assigned = await item(service, { assigneeId: contractor._id });
    await item(service, { assigneeId: karan._id });
    const auth = await tokenFor(contractor);
    const list = await api().get(`/api/v1/projects/${service._id}/work-items`).set("Authorization", auth);
    expect(list.body.items.map((i: any) => i._id)).toEqual([assigned._id.toString()]);
    const project = await api().get(`/api/v1/projects/${service._id}`).set("Authorization", auth);
    expect(Object.keys(project.body).sort()).toEqual(["_id", "code", "name", "type"]);
  });

  it("6: only a client admin can accept deliverables; internal users never can", async () => {
    const deliverable = await item(service, { type: "deliverable", status: "submitted_to_client", visibility: "shared", clientDecision: "pending" });
    const { DeliverableReview } = await import("../modules/deliverables/deliverable-review.model.js");
    await DeliverableReview.create({ orgId: org._id, projectId: service._id, deliverableId: deliverable._id, submittedBy: karan._id });

    expect((await api().post(`/api/v1/deliverables/${deliverable._id}/decision`).set("Authorization", await tokenFor(karan)).send({ decision: "accepted" })).status).toBe(403);
    expect((await api().post(`/api/v1/deliverables/${deliverable._id}/decision`).set("Authorization", await tokenFor(client)).send({ decision: "accepted" })).status).toBe(403);
    expect((await api().post(`/api/v1/deliverables/${deliverable._id}/decision`).set("Authorization", await tokenFor(clientAdmin)).send({ decision: "accepted" })).status).toBe(200);
  });

  it("9: restricted permissions cannot be added to an external custom role", async () => {
    const sa = await createUser(org);
    await bind(sa, "SA", "organization", org._id);
    const clientRole = await Role.findOne({ orgId: null, code: "CL" });
    const res = await api()
      .post("/api/v1/admin/roles")
      .set("Authorization", await tokenFor(sa))
      .send({ sourceRoleId: clientRole!._id.toString(), code: "CLIENT_BILLING", name: "Client billing", addPermissions: ["rate.view"] });
    expect(res.status).toBe(422);
  });

  it("10: an Executive cannot approve a CR below the executive threshold", async () => {
    const cr = await ChangeRequest.create({
      number: "CR-901",
      title: "Small change",
      orgId: org._id,
      projectId: service._id,
      requestedBy: karan._id,
      status: "impact_assessed",
      hoursImpact: 10,
      estimatedCost: mongoose.Types.Decimal128.fromString("400000"),
    });
    const res = await api().post(`/api/v1/change-requests/${cr._id}/internal-decision`).set("Authorization", await tokenFor(executive)).send({ decision: "approved" });
    expect(res.status).toBe(403);
    const amRes = await api().post(`/api/v1/change-requests/${cr._id}/internal-decision`).set("Authorization", await tokenFor(am)).send({ decision: "approved" });
    expect(amRes.status).toBe(200);
  });

  it("product-only permissions are inert on service projects", async () => {
    const res = await api()
      .post(`/api/v1/projects/${service._id}/sprints`)
      .set("Authorization", await tokenFor(pg))
      .send({ name: "Sprint 1", startDate: "2026-10-01", endDate: "2026-10-14" });
    expect(res.status).toBe(422);
    const release = await api().post(`/api/v1/projects/${service._id}/releases`).set("Authorization", await tokenFor(pg)).send({ name: "R1", version: "1.0" });
    expect(release.status).toBe(403);
  });

  it("explain-access reports the matching binding", async () => {
    const sa = await createUser(org);
    await bind(sa, "SA", "organization", org._id);
    const res = await api()
      .get(`/api/v1/admin/explain-access?userId=${anita._id}&permission=task.create&scopeType=project&scopeId=${product._id}`)
      .set("Authorization", await tokenFor(sa));
    expect(res.status).toBe(200);
    expect(res.body.allowed).toBe(true);
    expect(res.body.grants[0].role).toBe("TM");
  });
});

describe("role bindings", () => {
  it("blocks client roles for internal users and enforces expiry limits for guests", async () => {
    const org = await createOrg();
    const ws = await createWorkspace(org);
    const acme = await createClient(org);
    const project = await createProject(org, ws, { type: "service", clientId: acme._id });
    const sa = await createUser(org);
    await bind(sa, "SA", "organization", org._id);
    const auth = await tokenFor(sa);
    const internal = await createUser(org);
    const guest = await createUser(org, { isExternal: true });
    const cl = await Role.findOne({ orgId: null, code: "CL" });
    const gu = await Role.findOne({ orgId: null, code: "GU" });

    const blocked = await api().post("/api/v1/admin/role-bindings").set("Authorization", auth).send({ userId: internal._id.toString(), roleId: cl!._id.toString(), scopeType: "project", scopeId: project._id.toString() });
    expect(blocked.status).toBe(422);

    const tooLong = await api()
      .post("/api/v1/admin/role-bindings")
      .set("Authorization", auth)
      .send({ userId: guest._id.toString(), roleId: gu!._id.toString(), scopeType: "project", scopeId: project._id.toString(), expiresAt: new Date(Date.now() + 200 * 86400000).toISOString() });
    expect(tooLong.status).toBe(422);

    const ok = await api().post("/api/v1/admin/role-bindings").set("Authorization", auth).send({ userId: guest._id.toString(), roleId: gu!._id.toString(), scopeType: "project", scopeId: project._id.toString() });
    expect(ok.status).toBe(201);
    expect(new Date(ok.body.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it("a PM can grant Team Member but not Program Manager", async () => {
    const org = await createOrg();
    const ws = await createWorkspace(org);
    const project = await createProject(org, ws);
    const pm = await createUser(org);
    await bind(pm, "PM", "project", project._id);
    const target = await createUser(org);
    const tm = await Role.findOne({ orgId: null, code: "TM" });
    const pgRole = await Role.findOne({ orgId: null, code: "PG" });
    const auth = await tokenFor(pm);

    const ok = await api().post(`/api/v1/projects/${project._id}/members`).set("Authorization", auth).send({ userId: target._id.toString(), roleId: tm!._id.toString() });
    expect(ok.status).toBe(201);
    const denied = await api().post("/api/v1/admin/role-bindings").set("Authorization", auth).send({ userId: target._id.toString(), roleId: pgRole!._id.toString(), scopeType: "workspace", scopeId: ws._id.toString() });
    expect(denied.status).toBe(403);
  });

  it("granting Finance Manager needs a second Super Admin and is blocked for a service PM", async () => {
    const org = await createOrg();
    const ws = await createWorkspace(org);
    const service = await createProject(org, ws, { type: "service", clientId: (await createClient(org))._id });
    const sa1 = await createUser(org);
    const sa2 = await createUser(org);
    await bind(sa1, "SA", "organization", org._id);
    await bind(sa2, "SA", "organization", org._id);
    const fnRole = await Role.findOne({ orgId: null, code: "FN" });
    const target = await createUser(org);
    const pmOnService = await createUser(org);
    await bind(pmOnService, "PM", "project", service._id);

    const pending = await api().post("/api/v1/admin/role-bindings").set("Authorization", await tokenFor(sa1)).send({ userId: target._id.toString(), roleId: fnRole!._id.toString(), scopeType: "organization" });
    expect(pending.status).toBe(201);
    expect(pending.body.status).toBe("pending_approval");
    expect((await api().post(`/api/v1/admin/role-bindings/${pending.body._id}/approve`).set("Authorization", await tokenFor(sa1))).status).toBe(403);
    expect((await api().post(`/api/v1/admin/role-bindings/${pending.body._id}/approve`).set("Authorization", await tokenFor(sa2))).status).toBe(200);

    const toxic = await api().post("/api/v1/admin/role-bindings").set("Authorization", await tokenFor(sa1)).send({ userId: pmOnService._id.toString(), roleId: fnRole!._id.toString(), scopeType: "organization" });
    expect(toxic.status).toBe(422);
  });
});
