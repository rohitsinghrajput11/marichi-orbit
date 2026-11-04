import { beforeAll, describe, expect, it } from "vitest";
import { Organization } from "../modules/organizations/organization.model.js";
import { api, bind, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let product: any, pm: any, pmAuth: string;

beforeAll(async () => {
  const org = await createOrg();
  const ws = await createWorkspace(org);
  product = await createProject(org, ws, { type: "product" });
  pm = await createUser(org);
  await bind(pm, "PM", "project", product._id);
  pmAuth = await tokenFor(pm);
  await Organization.updateOne(
    { _id: org._id },
    {
      customFields: [
        { key: "component", label: "Component", type: "dropdown", options: ["api", "web"], entity: "work_item", projectType: "product", required: true },
        { key: "points", label: "Points", type: "number", entity: "work_item", projectType: "both" },
        { key: "reviewer", label: "Reviewer", type: "user", entity: "work_item", projectType: "both" },
        { key: "region", label: "Region", type: "text", entity: "work_item", projectType: "service" },
        { key: "budgetCode", label: "Budget code", type: "text", entity: "project", projectType: "both" },
      ],
    }
  );
});

const create = (body: any) => api().post(`/api/v1/projects/${product._id}/work-items`).set("Authorization", pmAuth).send(body);
const update = (id: any, body: any) => api().patch(`/api/v1/work-items/${id}`).set("Authorization", pmAuth).send(body);

describe("work item custom fields", () => {
  it("validates required, typed and unknown fields on create", async () => {
    expect((await create({ title: "No fields", type: "task" })).status).toBe(400);
    expect((await create({ title: "Bad option", type: "task", customFields: { component: "mobile" } })).status).toBe(400);
    expect((await create({ title: "Bad number", type: "task", customFields: { component: "api", points: "3" } })).status).toBe(400);
    expect((await create({ title: "Service field", type: "task", customFields: { component: "api", region: "EU" } })).status).toBe(400);
    expect((await create({ title: "Project field", type: "task", customFields: { component: "api", budgetCode: "X" } })).status).toBe(400);
    const ok = await create({ title: "Valid", type: "task", customFields: { component: "api", points: 3, reviewer: pm._id.toString() } });
    expect(ok.status).toBe(201);
    expect(ok.body.customFields.component).toBe("api");
  });

  it("validates on update and exposes definitions on the detail view", async () => {
    const item = await create({ title: "Editable", type: "task", customFields: { component: "web" } });
    expect((await update(item.body._id, { customFields: { points: 2 } })).status).toBe(400);
    expect((await update(item.body._id, { customFields: { component: "web", reviewer: "nope" } })).status).toBe(400);
    const updated = await update(item.body._id, { customFields: { component: "api", points: 5 } });
    expect(updated.status).toBe(200);
    const detail = await api().get(`/api/v1/work-items/${item.body._id}`).set("Authorization", pmAuth);
    expect(detail.body.customFields).toEqual({ component: "api", points: 5 });
    expect(detail.body.customFieldDefs.map((d: any) => d.key)).toEqual(["component", "points", "reviewer"]);
  });
});
