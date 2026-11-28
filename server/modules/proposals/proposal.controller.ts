import type { Request, Response } from "express";
import * as service from "./proposal.service.js";

const id = (req: Request) => String(req.params.proposalId);
const token = (req: Request) => String(req.params.token);

function pdf(res: Response, file: { number: string; buffer: Buffer }) {
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${file.number}.pdf"`);
  res.send(file.buffer);
}

export async function list(req: Request, res: Response) {
  res.json(await service.listProposals(req.user!, req.validatedQuery));
}

export async function get(req: Request, res: Response) {
  res.json(await service.getProposal(req.user!, id(req)));
}

export async function create(req: Request, res: Response) {
  res.status(201).json(await service.createProposal(req.user!, req.body));
}

export async function update(req: Request, res: Response) {
  res.json(await service.updateProposal(req.user!, id(req), req.body));
}

export async function remove(req: Request, res: Response) {
  await service.deleteProposal(req.user!, id(req));
  res.status(204).end();
}

export async function send(req: Request, res: Response) {
  res.json(await service.sendProposal(req.user!, id(req), req.body?.to));
}

export async function setStatus(req: Request, res: Response) {
  res.json(await service.setStatus(req.user!, id(req), req.body.status));
}

export async function convert(req: Request, res: Response) {
  res.json(await service.retryConvert(req.user!, id(req)));
}

export async function download(req: Request, res: Response) {
  pdf(res, await service.proposalPdf(req.user!, id(req)));
}

export async function publicView(req: Request, res: Response) {
  res.json(await service.publicView(token(req)));
}

export async function publicPdf(req: Request, res: Response) {
  pdf(res, await service.publicPdf(token(req)));
}

export async function accept(req: Request, res: Response) {
  res.json(await service.accept(token(req), req.body, { ip: req.ip, userAgent: req.get("user-agent") }));
}

export async function signedPdf(req: Request, res: Response) {
  pdf(res, await service.signedPdf(req.user!, id(req)));
}

export async function publicSignedPdf(req: Request, res: Response) {
  pdf(res, await service.publicSignedPdf(token(req)));
}

export async function decline(req: Request, res: Response) {
  res.json(await service.decline(token(req), req.body ?? {}));
}
