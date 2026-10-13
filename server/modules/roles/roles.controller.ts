import type { Request, Response } from "express";
import * as rolesService from "./roles.service.js";
import { userPermissions } from "./authorization.service.js";
import { PERMISSIONS } from "./roles.data.js";

export async function listRoles(req: Request, res: Response) {
  res.json(await rolesService.listRoles(req.user!));
}

export async function getRole(req: Request, res: Response) {
  res.json(await rolesService.getRole(req.user!, String(req.params.roleId)));
}

export async function listPermissions(_req: Request, res: Response) {
  res.json(PERMISSIONS);
}

export async function createRole(req: Request, res: Response) {
  res.status(201).json(await rolesService.createCustomRole(req.user!, req.body));
}

export async function updateRole(req: Request, res: Response) {
  res.json(await rolesService.updateCustomRole(req.user!, String(req.params.roleId), req.body));
}

export async function approveRole(req: Request, res: Response) {
  res.json(await rolesService.approveRole(req.user!, String(req.params.roleId)));
}

export async function retireRole(req: Request, res: Response) {
  res.json(await rolesService.retireRole(req.user!, String(req.params.roleId)));
}

export async function listBindings(req: Request, res: Response) {
  res.json(await rolesService.listBindings(req.user!, req.validatedQuery));
}

export async function grantBinding(req: Request, res: Response) {
  res.status(201).json(await rolesService.grantBinding(req.user!, req.body));
}

export async function approveBinding(req: Request, res: Response) {
  res.json(await rolesService.approveBinding(req.user!, String(req.params.bindingId)));
}

export async function revokeBinding(req: Request, res: Response) {
  res.json(await rolesService.revokeBinding(req.user!, String(req.params.bindingId), req.body?.reason));
}

export async function listFieldPolicies(req: Request, res: Response) {
  res.json(await rolesService.listFieldPolicies(req.user!));
}

export async function listSodRules(req: Request, res: Response) {
  res.json(await rolesService.listSodRules(req.user!));
}

export async function explain(req: Request, res: Response) {
  res.json(await rolesService.explainAccess(req.user!, req.validatedQuery));
}

export async function myPermissions(req: Request, res: Response) {
  const { scopeType, scopeId } = req.query as Record<string, string>;
  const target = scopeType && scopeId ? await rolesService.resolveScope(req.user!.orgId, scopeType, scopeId) : {};
  res.json(await userPermissions(req.user!, target));
}
