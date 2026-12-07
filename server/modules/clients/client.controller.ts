import type { Request, Response } from "express";
import * as clientService from "./client.service.js";

export async function listClientUsers(req: Request, res: Response) {
  res.json(await clientService.listClientUsers(req.user!, String(req.params.clientId)));
}

export async function listClients(req: Request, res: Response) {
  res.json(await clientService.listClients(req.user!, req.validatedQuery));
}

export async function getClient(req: Request, res: Response) {
  res.json(await clientService.getClient(req.user!, String(req.params.clientId)));
}

export async function createClient(req: Request, res: Response) {
  res.status(201).json(await clientService.createClient(req.user!, req.body));
}

export async function sendClientInvite(req: Request, res: Response) {
  res.json(await clientService.sendClientInvite(req.user!, String(req.params.clientId)));
}

export async function sendPendingInvites(req: Request, res: Response) {
  res.json(await clientService.sendPendingInvites(req.user!));
}

export async function updateClient(req: Request, res: Response) {
  res.json(await clientService.updateClient(req.user!, String(req.params.clientId), req.body));
}

export async function deactivateClient(req: Request, res: Response) {
  res.json(await clientService.deactivateClient(req.user!, String(req.params.clientId)));
}

export async function addContract(req: Request, res: Response) {
  res.status(201).json(await clientService.addContract(req.user!, String(req.params.clientId), req.body));
}

export async function updateContract(req: Request, res: Response) {
  res.json(await clientService.updateContract(req.user!, String(req.params.clientId), String(req.params.contractId), req.body));
}

export async function removeContract(req: Request, res: Response) {
  res.json(await clientService.removeContract(req.user!, String(req.params.clientId), String(req.params.contractId)));
}
