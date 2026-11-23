import type { Request, Response } from "express";
import * as rateCardService from "./rate-card.service.js";

const rateCardId = (req: Request) => String(req.params.rateCardId);

export async function listRateCards(req: Request, res: Response) {
  res.json(await rateCardService.listRateCards(req.user!, req.validatedQuery.projectId));
}

export async function getRateCard(req: Request, res: Response) {
  res.json(await rateCardService.getRateCard(req.user!, rateCardId(req)));
}

export async function createRateCard(req: Request, res: Response) {
  res.status(201).json(await rateCardService.createRateCard(req.user!, req.body));
}

export async function updateRateCard(req: Request, res: Response) {
  res.json(await rateCardService.updateRateCard(req.user!, rateCardId(req), req.body));
}

export async function approveRateCard(req: Request, res: Response) {
  res.json(await rateCardService.approveRateCard(req.user!, rateCardId(req)));
}

export async function discardRateChange(req: Request, res: Response) {
  res.json(await rateCardService.discardRateChange(req.user!, rateCardId(req)));
}

export async function retireRateCard(req: Request, res: Response) {
  res.json(await rateCardService.retireRateCard(req.user!, rateCardId(req)));
}
