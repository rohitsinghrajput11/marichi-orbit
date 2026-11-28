import ExcelJS from "exceljs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent: { to: string; subject: string; attachments?: any[] }[] = [];
vi.mock("../modules/notifications/mailer.js", () => ({
  emailDriver: () => "log",
  deliverEmail: async (to: string, subject: string, _body = "", attachments?: any[]) => {
    sent.push({ to, subject, attachments });
    return "logged";
  },
}));

const { Proposal } = await import("../modules/proposals/proposal.model.js");
const { WorkItem } = await import("../modules/work-items/work-item.model.js");
const { documentHash } = await import("../modules/proposals/proposal.service.js");
const { api, bind, createClient, createOrg, createProject, createUser, createWorkspace, tokenFor, useTestDatabase } = await import("./helpers.js");

useTestDatabase();

let org: any, ws: any, project: any, pm: any, dev: any, sa: any, pmAuth: string, devAuth: string, saAuth: string;

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const binary = (r: any, cb: any) => {
  const chunks: Buffer[] = [];
  r.on("data", (c: Buffer) => chunks.push(c));
  r.on("end", () => cb(null, Buffer.concat(chunks)));
};

beforeAll(async () => {
  org = await createOrg();
  ws = await createWorkspace(org);
  const client = await createClient(org);
  pm = await createUser(org);
  dev = await createUser(org);
  sa = await createUser(org);
  project = await createProject(org, ws, { type: "service", clientId: client._id, status: "active" });
  await bind(pm, "PM", "project", project._id);
  await bind(dev, "TM", "project", project._id);
  await bind(sa, "SA", "organization", org._id);
  pmAuth = await tokenFor(pm);
  devAuth = await tokenFor(dev);
  saAuth = await tokenFor(sa);
});

beforeEach(() => {
  sent.length = 0;
});

describe("task templates", () => {
  it("creates a checklist template and applies it to a project with due dates and subtasks", async () => {
    const created = await api().post("/api/v1/task-templates").set("Authorization", saAuth).send({
      name: "Client onboarding",
      projectType: "both",
      items: [
        { title: "Kick-off call", offsetDays: 0, priority: "high", checklist: ["Agenda", "Invite"] },
        { title: "Collect brand assets", offsetDays: 3, subtasks: ["Logo files", "Fonts"] },
      ],
    });
    expect(created.status).toBe(201);
    expect((await api().post("/api/v1/task-templates").set("Authorization", devAuth).send({ name: "x", items: [{ title: "x" }] })).status).toBe(403);

    const list = await api().get("/api/v1/task-templates?projectType=service").set("Authorization", pmAuth);
    expect(list.body.map((t: any) => t.name)).toContain("Client onboarding");

    const applied = await api().post(`/api/v1/projects/${project._id}/task-templates/${created.body._id}/apply`).set("Authorization", pmAuth).send({ startDate: "2030-03-02", assigneeId: dev._id.toString() });
    expect(applied.status).toBe(201);
    expect(applied.body.created).toHaveLength(4);
    const kickoff = await WorkItem.findOne({ projectId: project._id, title: "Kick-off call" }).lean();
    expect(kickoff?.dueDate?.toISOString().slice(0, 10)).toBe("2030-03-02");
    expect(kickoff?.checklist.map((c) => c.text)).toEqual(["Agenda", "Invite"]);
    const assets = await WorkItem.findOne({ projectId: project._id, title: "Collect brand assets" }).lean();
    expect(assets?.dueDate?.toISOString().slice(0, 10)).toBe("2030-03-05");
    expect(await WorkItem.countDocuments({ parentId: assets!._id, type: "subtask" })).toBe(2);

    const fromItems = await api().post("/api/v1/task-templates/from-items").set("Authorization", saAuth).send({ name: "Copied", ids: [kickoff!._id, assets!._id] });
    expect(fromItems.status).toBe(201);
    expect(fromItems.body.items.map((i: any) => i.offsetDays)).toEqual([0, 3]);
    expect(fromItems.body.items[1].subtasks).toEqual(["Logo files", "Fonts"]);
  });
});

describe("bulk edit and saved filters", () => {
  it("updates several tasks at once and keeps personal saved filters", async () => {
    const items = await WorkItem.find({ projectId: project._id, type: { $ne: "subtask" } }).select("_id").lean();
    const res = await api().patch(`/api/v1/projects/${project._id}/work-items/bulk`).set("Authorization", pmAuth).send({ ids: items.map((i) => i._id), changes: { priority: "low", dueDate: "2030-04-01" } });
    expect(res.status).toBe(200);
    expect(res.body.updated).toBe(items.length);
    expect(await WorkItem.countDocuments({ _id: { $in: items.map((i) => i._id) }, priority: "low" })).toBe(items.length);

    const view = await api().post("/api/v1/saved-views").set("Authorization", devAuth).send({ name: "Due this week", filters: { preset: "this_week", priority: "high,critical" } });
    expect(view.status).toBe(201);
    const mine = await api().get("/api/v1/saved-views").set("Authorization", devAuth);
    expect(mine.body.map((v: any) => v.name)).toEqual(["Due this week"]);
    expect((await api().get("/api/v1/saved-views").set("Authorization", pmAuth)).body).toHaveLength(0);
  });
});

describe("branding", () => {
  it("stores a logo and colour and uses them in exports", async () => {
    expect((await api().put("/api/v1/organizations/current/logo").set("Authorization", saAuth).attach("file", Buffer.from("not an image"), "x.png")).status).toBe(400);
    expect((await api().put("/api/v1/organizations/current/logo").set("Authorization", devAuth).attach("file", PNG, "logo.png")).status).toBe(403);
    expect((await api().put("/api/v1/organizations/current/logo").set("Authorization", saAuth).attach("file", PNG, "logo.png")).body).toEqual({ hasLogo: true });
    expect((await api().patch("/api/v1/organizations/current").set("Authorization", saAuth).send({ brandColor: "#123abc" })).status).toBe(200);
    const org = await api().get("/api/v1/organizations/current").set("Authorization", saAuth);
    expect(org.body.hasLogo).toBe(true);
    expect(org.body.brandColor).toBe("#123abc");
    expect(JSON.stringify(org.body)).not.toContain("\"data\"");
    const logo = await api().get("/api/v1/organizations/current/logo").set("Authorization", saAuth).buffer(true).parse(binary);
    expect(logo.headers["content-type"]).toBe("image/png");

    const xlsx = await api().get(`/api/v1/reports/projects/${project._id}/work-items/export?format=xlsx`).set("Authorization", pmAuth).buffer(true).parse(binary);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(xlsx.body);
    expect((book.worksheets[0]!.getRow(1).getCell(1).fill as any).fgColor.argb).toBe("FF123ABC");
    const pdf = await api().get(`/api/v1/reports/projects/${project._id}/work-items/export?format=pdf`).set("Authorization", pmAuth).buffer(true).parse(binary);
    expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");
  });
});

describe("e-signature", () => {
  it("captures a signature with IP, time and fingerprint and produces a signed PDF", async () => {
    const created = await api().post("/api/v1/proposals").set("Authorization", saAuth).send({
      title: "Retainer",
      prospect: { name: "Sam Lee", company: "Lumen Co", email: "sam@lumen.test" },
      workspaceId: ws._id,
      lines: [{ description: "Monthly support", quantity: 3, rate: "1000" }],
      contractText: "1. Scope: monthly support.\n2. Payment within 15 days.",
    });
    const send = await api().post(`/api/v1/proposals/${created.body._id}/send`).set("Authorization", saAuth).send({});
    const token = new URL(send.body.link).searchParams.get("token")!;
    const view = await api().get(`/api/v1/public/proposals/${token}`);
    expect(view.body.requireSignature).toBe(true);
    expect(view.body.contractText).toContain("Scope");

    expect((await api().post(`/api/v1/public/proposals/${token}/accept`).send({ name: "Sam Lee", email: "sam@lumen.test" })).status).toBe(400);
    sent.length = 0;
    const signed = await api().post(`/api/v1/public/proposals/${token}/accept`).set("User-Agent", "TestBrowser/1.0").send({ name: "Sam Lee", email: "sam@lumen.test", title: "Director", agree: true });
    expect(signed.status).toBe(200);

    const saved = await Proposal.findById(created.body._id).lean();
    expect(saved?.signature?.name).toBe("Sam Lee");
    expect(saved?.signature?.userAgent).toBe("TestBrowser/1.0");
    expect(saved?.signature?.ip).toBeTruthy();
    expect(saved?.signature?.documentHash).toBe(documentHash(saved));
    expect(sent.some((m) => m.to === "sam@lumen.test" && m.attachments?.[0]?.filename === `${created.body.number}-signed.pdf`)).toBe(true);

    const after = await api().get(`/api/v1/public/proposals/${token}`);
    expect(after.body.signature).toMatchObject({ name: "Sam Lee", title: "Director", valid: true });
    const pdf = await api().get(`/api/v1/proposals/${created.body._id}/signed-pdf`).set("Authorization", saAuth).buffer(true).parse(binary);
    expect(pdf.status).toBe(200);
    expect((await api().get(`/api/v1/public/proposals/${token}/signed-pdf`).buffer(true).parse(binary)).status).toBe(200);

    await Proposal.updateOne({ _id: created.body._id }, { contractText: "tampered" });
    expect((await api().get(`/api/v1/public/proposals/${token}`)).body.signature.valid).toBe(false);
  });
});
