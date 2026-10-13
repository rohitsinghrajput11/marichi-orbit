import { describe, expect, it } from "vitest";
import { CONDITIONS, MATRIX, PERMISSIONS, ROLE_COLUMNS, SYSTEM_ROLES, buildRolePermissions } from "../modules/roles/roles.data.js";

const roles = buildRolePermissions();
const has = (role: string, code: string) => roles[role]!.some((p) => p.code === code);
const grant = (role: string, code: string) => roles[role]!.find((p) => p.code === code);

describe("role-permission matrix (PRD B7)", () => {
  it("defines exactly the 15 system roles", () => {
    expect(SYSTEM_ROLES.map((r) => r.code).sort()).toEqual(["AM", "AUD", "CL", "CT", "EX", "FN", "GU", "OA", "PD", "PG", "PM", "SA", "SEC", "TL", "TM"]);
  });

  it("maps every conditional cell to a documented condition", () => {
    for (const [permission, cells] of MATRIX) {
      ROLE_COLUMNS.forEach((role, index) => {
        if (cells[index] === "C") expect(CONDITIONS[role]?.[permission], `${role} × ${permission}`).toBeDefined();
      });
    }
  });

  it("only references catalogued permissions", () => {
    const codes = new Set(PERMISSIONS.map((p) => p.code));
    for (const list of Object.values(roles)) for (const p of list) expect(codes.has(p.code), p.code).toBe(true);
  });

  it("matches key matrix cells", () => {
    expect(has("SA", "project.delete")).toBe(true);
    expect(has("OA", "project.delete")).toBe(false);
    expect(has("SEC", "project.view")).toBe(false);
    expect(has("CL", "request.create")).toBe(true);
    expect(has("SA", "request.create")).toBe(false);
    expect(has("FN", "time.unlock")).toBe(true);
    expect(has("PM", "time.unlock")).toBe(false);
    expect(has("PM", "roadmap.manage")).toBe(false);
    expect(has("PM", "release.manage")).toBe(true);
    expect(has("AUD", "org.audit.view")).toBe(true);
    expect(has("AUD", "project.view")).toBe(false);
  });

  it("gives Team Members only own-item update and self-assign", () => {
    expect(has("TM", "task.update")).toBe(false);
    expect(grant("TM", "task.update.own")?.conditions).toEqual(["own_item"]);
    expect(grant("TM", "task.assign.self")?.conditions).toEqual(["self_assign"]);
  });

  it("restricts client, contractor and guest grants with conditions", () => {
    expect(grant("CL", "task.view")?.conditions).toEqual(["same_client", "shared_only"]);
    expect(grant("CL", "deliverable.accept")?.conditions).toContain("client_admin");
    expect(grant("CT", "task.view")?.conditions).toEqual(["assigned_only"]);
    expect(grant("GU", "task.view")?.conditions).toEqual(["shared_only"]);
    expect(grant("PM", "budget.view")?.conditions).toEqual(["hours_only"]);
    expect(grant("AM", "cr.approve.internal")?.conditions).toEqual(["amount_limit"]);
  });

  it("never grants internal or restricted permissions to external roles", () => {
    const sensitive = new Set(PERMISSIONS.filter((p) => p.sensitivity === "internal" || p.sensitivity === "restricted").map((p) => p.code));
    for (const role of SYSTEM_ROLES.filter((r) => r.isExternal)) {
      for (const p of roles[role.code]!) expect(sensitive.has(p.code), `${role.code} has ${p.code}`).toBe(false);
    }
  });
});
