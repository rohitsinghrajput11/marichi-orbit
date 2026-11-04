import { beforeAll, describe, expect, it } from "vitest";
import { AuditEvent } from "../modules/audit/audit-event.model.js";
import { Milestone } from "../modules/milestones/milestone.model.js";
import { Notification } from "../modules/notifications/notification.model.js";
import { Project } from "../modules/projects/project.model.js";
import { WorkItem } from "../modules/work-items/work-item.model.js";
import { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, project: any, pm: any, am: any, clientAdmin: any, finance: any;

beforeAll(async () => {
  org = await createOrg();
  const ws = await createWorkspace(org);
  const acme = await createClient(org);
  project = await createProject(org, ws, { type: "service", clientId: acme._id, projectManagerId: undefined });
  pm = await createUser(org);
  am = await createUser(org);
  finance = await createUser(org);
  clientAdmin = await createUser(org, { isExternal: true, clientId: acme._id, isClientAdmin: true });
  await bind(pm, "PM", "project", project._id);
  await bind(am, "AM", "client", acme._id);
  await bind(finance, "FN", "organization", org._id);
  await bind(clientAdmin, "CL", "project", project._id, { expiresAt: new Date(Date.now() + 30 * 86400000) });
  await Project.updateOne({ _id: project._id }, { projectManagerId: pm._id });
});

describe("deliverable acceptance", () => {
  it("submits to the client, accepts, completes the milestone and flags billing to Finance", async () => {
    const pmAuth = await tokenFor(pm);
    const milestone = await api().post(`/api/v1/projects/${project._id}/milestones`).set("Authorization", await tokenFor(am)).send({ name: "Phase 1", isBillingMilestone: true, billingAmount: "250000.00", dueDate: "2026-12-01" });
    expect(milestone.status).toBe(201);

    const deliverable = await api().post(`/api/v1/projects/${project._id}/work-items`).set("Authorization", pmAuth).send({ title: "Design doc", type: "deliverable", dueDate: "2026-11-30", milestoneId: milestone.body._id, assigneeId: pm._id.toString() });
    expect(deliverable.status).toBe(201);
    expect((await api().post(`/api/v1/deliverables/${deliverable.body._id}/submit`).set("Authorization", pmAuth).send({})).status).toBe(422);

    await api().patch(`/api/v1/work-items/${deliverable.body._id}`).set("Authorization", pmAuth).send({ status: "in_progress" });
    const submitted = await api().post(`/api/v1/deliverables/${deliverable.body._id}/submit`).set("Authorization", pmAuth).send({ note: "Please review" });
    expect(submitted.status).toBe(201);
    expect(await Notification.countDocuments({ userId: clientAdmin._id, type: "deliverable_submitted" })).toBe(1);

    const clientAuth = await tokenFor(clientAdmin);
    const pending = await api().get("/api/v1/deliverables/pending").set("Authorization", clientAuth);
    expect(pending.body.map((d: any) => d._id)).toContain(deliverable.body._id);

    const accepted = await api().post(`/api/v1/deliverables/${deliverable.body._id}/decision`).set("Authorization", clientAuth).send({ decision: "accepted" });
    expect(accepted.status).toBe(200);
    expect((await api().post(`/api/v1/deliverables/${deliverable.body._id}/decision`).set("Authorization", clientAuth).send({ decision: "accepted" })).status).toBe(409);

    const done = await WorkItem.findById(deliverable.body._id);
    expect(done!.status).toBe("accepted");
    const completed = await Milestone.findById(milestone.body._id);
    expect(completed!.status).toBe("completed");
    expect(completed!.billingStatus).toBe("ready_for_invoice");
    expect(await Notification.countDocuments({ userId: finance._id, type: "billing_milestone_ready" })).toBe(1);
    expect(await AuditEvent.countDocuments({ action: "deliverable.accepted" })).toBe(1);
  });

  it("marks a rejected deliverable as Rejected with the reason and lets the team rework it", async () => {
    const pmAuth = await tokenFor(pm);
    const deliverable = await api().post(`/api/v1/projects/${project._id}/work-items`).set("Authorization", pmAuth).send({ title: "Prototype", type: "deliverable", dueDate: "2026-11-30", assigneeId: pm._id.toString() });
    await api().patch(`/api/v1/work-items/${deliverable.body._id}`).set("Authorization", pmAuth).send({ status: "in_progress" });
    await api().post(`/api/v1/deliverables/${deliverable.body._id}/submit`).set("Authorization", pmAuth).send({});

    const clientAuth = await tokenFor(clientAdmin);
    expect((await api().post(`/api/v1/deliverables/${deliverable.body._id}/decision`).set("Authorization", clientAuth).send({ decision: "rejected" })).status).toBe(400);
    const rejected = await api().post(`/api/v1/deliverables/${deliverable.body._id}/decision`).set("Authorization", clientAuth).send({ decision: "rejected", reason: "Colours are off" });
    expect(rejected.status).toBe(200);
    const item = await WorkItem.findById(deliverable.body._id);
    expect(item!.status).toBe("rejected");
    expect(item!.clientDecision).toBe("rejected");
    const reviews = await api().get(`/api/v1/deliverables/${deliverable.body._id}/reviews`).set("Authorization", pmAuth);
    expect(reviews.body[0].reason).toBe("Colours are off");
    expect((await api().post(`/api/v1/deliverables/${deliverable.body._id}/submit`).set("Authorization", pmAuth).send({})).status).toBe(422);
    expect((await api().patch(`/api/v1/work-items/${deliverable.body._id}`).set("Authorization", pmAuth).send({ status: "done" })).status).toBe(422);
    const reworked = await api().patch(`/api/v1/work-items/${deliverable.body._id}`).set("Authorization", pmAuth).send({ status: "in_progress" });
    expect(reworked.status).toBe(200);
    expect((await api().post(`/api/v1/deliverables/${deliverable.body._id}/submit`).set("Authorization", pmAuth).send({})).status).toBe(201);
  });
});

describe("change requests", () => {
  it("follows raise → assess → internal → client approval and updates budget, date and tasks", async () => {
    const clientAuth = await tokenFor(clientAdmin);
    const raised = await api().post(`/api/v1/projects/${project._id}/change-requests`).set("Authorization", clientAuth).send({ title: "Add SSO", description: "Need Google login" });
    expect(raised.status).toBe(201);
    const id = raised.body._id;

    expect((await api().post(`/api/v1/change-requests/${id}/client-decision`).set("Authorization", clientAuth).send({ decision: "approved" })).status).toBe(409);
    expect((await api().post(`/api/v1/change-requests/${id}/assess`).set("Authorization", clientAuth).send({ scopeImpact: "x", hoursImpact: 1, estimatedCost: "1" })).status).toBe(403);

    const newEnd = "2027-03-31";
    const assessed = await api()
      .post(`/api/v1/change-requests/${id}/assess`)
      .set("Authorization", await tokenFor(pm))
      .send({ scopeImpact: "SSO module", hoursImpact: 40, estimatedCost: "120000.50", newEndDate: newEnd, proposedTasks: [{ title: "Integrate OIDC", estimateHours: 24 }] });
    expect(assessed.status).toBe(200);
    expect((await api().post(`/api/v1/change-requests/${id}/client-decision`).set("Authorization", clientAuth).send({ decision: "approved" })).status).toBe(409);

    const internal = await api().post(`/api/v1/change-requests/${id}/internal-decision`).set("Authorization", await tokenFor(am)).send({ decision: "approved" });
    expect(internal.status).toBe(200);
    expect((await api().post(`/api/v1/change-requests/${id}/internal-decision`).set("Authorization", await tokenFor(am)).send({ decision: "approved" })).status).toBe(409);

    const before = await Project.findById(project._id).lean();
    const final = await api().post(`/api/v1/change-requests/${id}/client-decision`).set("Authorization", clientAuth).send({ decision: "approved" });
    expect(final.status).toBe(200);
    expect(final.body.estimatedCost).toBe("120000.50");
    expect((await api().post(`/api/v1/change-requests/${id}/client-decision`).set("Authorization", clientAuth).send({ decision: "approved" })).status).toBe(409);

    const after = await Project.findById(project._id).lean();
    expect(after!.serviceDetails!.budgetHours).toBe(before!.serviceDetails!.budgetHours! + 40);
    expect(after!.serviceDetails!.contractValue!.toString()).toBe("1120000.50");
    expect(after!.dueDate!.toISOString().slice(0, 10)).toBe(newEnd);
    expect(await WorkItem.countDocuments({ projectId: project._id, title: "Integrate OIDC" })).toBe(1);
    expect(await AuditEvent.countDocuments({ action: "cr.client_approved" })).toBe(1);
  });

  it("stops the creator approving their own CR and enforces Account Manager limits", async () => {
    const amAuth = await tokenFor(am);
    const own = await api().post(`/api/v1/projects/${project._id}/change-requests`).set("Authorization", amAuth).send({ title: "Own" });
    await api().post(`/api/v1/change-requests/${own.body._id}/assess`).set("Authorization", await tokenFor(pm)).send({ scopeImpact: "x", hoursImpact: 2, estimatedCost: "1000" });
    expect((await api().post(`/api/v1/change-requests/${own.body._id}/internal-decision`).set("Authorization", amAuth).send({ decision: "approved" })).status).toBe(403);

    const big = await api().post(`/api/v1/projects/${project._id}/change-requests`).set("Authorization", await tokenFor(pm)).send({ title: "Big" });
    await api().post(`/api/v1/change-requests/${big.body._id}/assess`).set("Authorization", await tokenFor(pm)).send({ scopeImpact: "x", hoursImpact: 500, estimatedCost: "900000" });
    expect((await api().post(`/api/v1/change-requests/${big.body._id}/internal-decision`).set("Authorization", amAuth).send({ decision: "approved" })).status).toBe(403);
  });

  it("converts a client request into a task", async () => {
    const clientAuth = await tokenFor(clientAdmin);
    const request = await api().post(`/api/v1/projects/${project._id}/work-items`).set("Authorization", clientAuth).send({ title: "Please add export", type: "client_request", dueDate: "2026-12-01" });
    expect(request.status).toBe(201);
    expect(request.body.visibility).toBe("shared");
    expect((await api().post(`/api/v1/projects/${project._id}/work-items`).set("Authorization", clientAuth).send({ title: "Sneaky", type: "task", dueDate: "2026-12-01" })).status).toBe(403);

    const converted = await api().post(`/api/v1/work-items/${request.body._id}/convert`).set("Authorization", await tokenFor(pm)).send({ to: "task", dueDate: "2026-12-15" });
    expect(converted.status).toBe(201);
    expect((await WorkItem.findById(request.body._id))!.status).toBe("done");
    expect((await api().post(`/api/v1/work-items/${request.body._id}/convert`).set("Authorization", await tokenFor(pm)).send({ to: "task" })).status).toBe(409);
  });
});
