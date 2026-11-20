import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { Client } from "../modules/clients/client.model.js";
import { Project } from "../modules/projects/project.model.js";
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
    expect((await api().get("/api/v1/imports/templates/users").set("Authorization", saAuth)).status).toBe(400);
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
});
