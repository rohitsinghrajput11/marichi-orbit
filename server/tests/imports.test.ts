import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { Client } from "../modules/clients/client.model.js";
import { Project } from "../modules/projects/project.model.js";
import { Team } from "../modules/teams/team.model.js";
import { User } from "../modules/users/user.model.js";
import { api, bind, createClient, createOrg, createUser, createWorkspace, tokenFor, useTestDatabase } from "./helpers.js";

useTestDatabase();

let org: any, ws: any, acme: any, sa: any, saAuth: string, tmAuth: string;

beforeAll(async () => {
  org = await createOrg();
  ws = await createWorkspace(org);
  acme = await createClient(org);
  sa = await createUser(org);
  await bind(sa, "SA", "organization", org._id);
  saAuth = await tokenFor(sa);
  tmAuth = await tokenFor(await createUser(org));
});

async function xlsx(rows: any[][]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Data");
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await workbook.xlsx.writeBuffer()).toString("base64");
}

describe("bulk import", () => {
  it("downloads templates", async () => {
    const res = await api().get("/api/v1/imports/templates/projects").set("Authorization", saAuth).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on("data", (c: Buffer) => chunks.push(c));
      r.on("end", () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(res.body);
    expect(workbook.worksheets[0]!.getRow(1).getCell(1).value).toBe("Name");
    expect((await api().get("/api/v1/imports/templates/nope").set("Authorization", saAuth)).status).toBe(400);
  });

  it("validates and imports clients from excel", async () => {
    const file = await xlsx([
      ["Name", "Company Name", "Email", "Contact Name", "Contact Email"],
      ["Globex", "Globex Inc", "ops@globex.test", "Hank", "hank@globex.test"],
      ["Initech", "", "", "Peter", "peter@initech.test"],
      [acme.name, "", "", "", ""],
      ["Dup", "", "ops@globex.test", "", ""],
      ["", "No name", "", "", ""],
    ]);
    const dry = await api().post("/api/v1/imports/clients").set("Authorization", saAuth).send({ xlsx: file, dryRun: true });
    expect(dry.status).toBe(200);
    expect(dry.body.results.map((r: any) => r.status)).toEqual(["valid", "valid", "invalid", "invalid", "invalid"]);
    expect(await Client.countDocuments({ orgId: org._id })).toBe(1);

    const csv = "Name,Email,Contact Name,Contact Email\nGlobex,ops@globex.test,Hank,hank@globex.test\nInitech,,Peter,peter@initech.test";
    const real = await api().post("/api/v1/imports/clients").set("Authorization", saAuth).send({ csv, dryRun: false });
    expect(real.body.created).toBe(2);
    expect(await User.exists({ email: "peter@initech.test", isExternal: true })).toBeTruthy();
    const again = await api().post("/api/v1/imports/clients").set("Authorization", saAuth).send({ csv, dryRun: true });
    expect(again.body.invalid).toBe(2);
    expect((await api().post("/api/v1/imports/clients").set("Authorization", tmAuth).send({ csv, dryRun: true })).status).toBe(403);
  });

  it("validates and imports projects from excel", async () => {
    const file = await xlsx([
      ["Name", "Type", "Workspace", "Client", "Start Date", "Due Date", "SOW ID", "Billing Model", "Contract Value", "Product Line", "Release Version", "Target Quarter"],
      ["Acme Site", "Service", ws.name, acme.name, new Date("2026-12-01"), new Date("2027-03-31"), "SOW-1", "Fixed Price", 50000, "", "", ""],
      ["Orbit Mobile", "product", "", "", "", "", "", "", "", "Mobile", "1.0", "2027-q1"],
      ["Bad service", "service", ws.name, "Nobody", "2026-12-01", "2027-01-01", "SOW-2", "fixed_price", "100", "", "", ""],
      ["Bad product", "product", ws.name, acme.name, "", "", "", "", "", "Mobile", "1.0", "2027-Q1"],
      ["Bad type", "internal", ws.name, "", "", "", "", "", "", "", "", ""],
    ]);
    const dry = await api().post("/api/v1/imports/projects").set("Authorization", saAuth).send({ xlsx: file, dryRun: true });
    expect(dry.status).toBe(200);
    expect(dry.body.results.map((r: any) => r.status)).toEqual(["valid", "valid", "invalid", "invalid", "invalid"]);

    const real = await api().post("/api/v1/imports/projects").set("Authorization", saAuth).send({ xlsx: file, dryRun: false });
    expect(real.body.created).toBe(2);
    const service = await Project.findOne({ orgId: org._id, name: "Acme Site" }).lean();
    expect(service?.type).toBe("service");
    expect(service?.clientId?.toString()).toBe(acme._id.toString());
    expect(service?.serviceDetails?.billingModel).toBe("fixed_price");
    expect(service?.code).toMatch(/^SVC-\d+$/);
    const product = await Project.findOne({ orgId: org._id, name: "Orbit Mobile" }).lean();
    expect(product?.productDetails?.targetQuarter).toBe("2027-Q1");
  });

  it("exports projects and clients and re-imports edits as updates", async () => {
    const projects = await download("/api/v1/imports/export/projects");
    const sheet = projects.worksheets[0]!;
    const headers = (sheet.getRow(1).values as any[]).slice(1);
    const col = (name: string) => headers.indexOf(name) + 1;
    expect(sheet.rowCount).toBe(3);
    const rows: any[][] = [headers];
    sheet.eachRow((row, i) => i > 1 && rows.push((row.values as any[]).slice(1)));
    const unchanged = await api().post("/api/v1/imports/projects").set("Authorization", saAuth).send({ xlsx: await xlsx(rows), dryRun: true });
    expect(unchanged.body.results.map((r: any) => r.status)).toEqual(["unchanged", "unchanged"]);

    const acmeRow = rows.find((r) => r[col("Name") - 1] === "Acme Site")!;
    acmeRow[col("Name") - 1] = "Acme Site v2";
    acmeRow[col("Budget Hours") - 1] = 120;
    acmeRow[col("Type") - 1] = "product";
    const blocked = await api().post("/api/v1/imports/projects").set("Authorization", saAuth).send({ xlsx: await xlsx(rows), dryRun: true });
    expect(blocked.body.results.find((r: any) => r.status === "invalid").errors).toContain("Type cannot be changed by upload");
    acmeRow[col("Type") - 1] = "service";
    const updated = await api().post("/api/v1/imports/projects").set("Authorization", saAuth).send({ xlsx: await xlsx(rows), dryRun: false });
    expect(updated.body.updated).toBe(1);
    expect(updated.body.created).toBe(0);
    const saved = await Project.findOne({ orgId: org._id, name: "Acme Site v2" }).lean();
    expect(saved?.serviceDetails?.budgetHours).toBe(120);

    const clients = await download("/api/v1/imports/export/clients");
    const csheet = clients.worksheets[0]!;
    const crows: any[][] = [];
    csheet.eachRow((row) => crows.push((row.values as any[]).slice(1)));
    const globex = crows.find((r) => r[0] === "Globex")!;
    globex[4] = "TAX-99";
    globex[5] = "Hank Hill";
    const cres = await api().post("/api/v1/imports/clients").set("Authorization", saAuth).send({ xlsx: await xlsx(crows), dryRun: false });
    expect(cres.body.updated).toBe(1);
    expect(cres.body.created).toBe(0);
    const g = await Client.findOne({ orgId: org._id, name: "Globex" }).lean();
    expect(g?.taxId).toBe("TAX-99");
    expect(g?.contacts?.[0]?.name).toBe("Hank Hill");
    expect(await Client.countDocuments({ orgId: org._id })).toBe(3);
  });

  it("imports clients without sending invites and sends them later", async () => {
    const csv = "Name,Email\nUmbrella,ceo@umbrella.test";
    const res = await api().post("/api/v1/imports/clients").set("Authorization", saAuth).send({ csv, dryRun: false, sendInvites: false });
    expect(res.body.created).toBe(1);
    const client = await Client.findOne({ orgId: org._id, name: "Umbrella" }).lean();
    expect(client?.invitePending).toBe(true);
    const sent = await api().post("/api/v1/clients/send-invites").set("Authorization", saAuth);
    expect(sent.body.sent).toBe(1);
    expect((await Client.findById(client!._id).lean())?.invitePending).toBe(false);
    expect((await api().post(`/api/v1/clients/${acme._id}/send-invite`).set("Authorization", saAuth)).status).toBe(422);
  });

  it("imports users and team members", async () => {
    const existing = await createUser(org, { email: "old.hand@team.test" });
    const product = await Project.findOne({ orgId: org._id, name: "Orbit Mobile" }).lean();
    const csv = [
      "Name,Email,Role,Scope,Scope Name,Designation,Team,Team Lead",
      `Asha,asha@team.test,TM,,${product!.code},Dev,Web Team,yes`,
      `Ben,ben@team.test,pg,,${ws.name},,Web Team,`,
      "Old Hand,old.hand@team.test,,,,,Web Team,",
      "Bad Role,bad@team.test,ZZ,,,,,",
      "Client Role,cl@team.test,CL,,,,,",
      "Wrong Scope,ws@team.test,TM,organization,,,,",
      "No Team,old.hand@team.test,,,,,,",
    ].join("\n");
    const dry = await api().post("/api/v1/imports/users").set("Authorization", saAuth).send({ csv, dryRun: true });
    expect(dry.body.results.map((r: any) => r.status)).toEqual(["valid", "valid", "update", "invalid", "invalid", "invalid", "invalid"]);

    const real = await api().post("/api/v1/imports/users").set("Authorization", saAuth).send({ csv: csv.split("\n").slice(0, 4).join("\n"), dryRun: false, sendInvites: false });
    expect(real.body.created).toBe(2);
    expect(real.body.updated).toBe(1);
    const asha = await User.findOne({ email: "asha@team.test" }).lean();
    expect(asha?.status).toBe("invited");
    const team = await Team.findOne({ orgId: org._id, name: "Web Team" }).lean();
    expect(team?.memberIds.map(String).sort()).toEqual([asha!._id, (await User.findOne({ email: "ben@team.test" }).lean())!._id, existing._id].map(String).sort());
    expect(team?.leadId?.toString()).toBe(asha!._id.toString());
    expect((await api().post("/api/v1/imports/users").set("Authorization", tmAuth).send({ csv, dryRun: true })).status).toBe(403);
  });
});

async function download(path: string) {
  const res = await api().get(path).set("Authorization", saAuth).buffer(true).parse((r, cb) => {
    const chunks: Buffer[] = [];
    r.on("data", (c: Buffer) => chunks.push(c));
    r.on("end", () => cb(null, Buffer.concat(chunks)));
  });
  expect(res.status).toBe(200);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(res.body);
  return workbook;
}
