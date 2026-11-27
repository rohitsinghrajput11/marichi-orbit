import type { Request, Response } from "express";
import * as service from "./booking.service.js";

export async function list(req: Request, res: Response) {
  res.json(await service.listBookings(req.user!, req.validatedQuery));
}

export async function create(req: Request, res: Response) {
  res.status(201).json(await service.createBooking(req.user!, req.body));
}

export async function update(req: Request, res: Response) {
  res.json(await service.updateBooking(req.user!, String(req.params.bookingId), req.body));
}

export async function remove(req: Request, res: Response) {
  await service.deleteBooking(req.user!, String(req.params.bookingId));
  res.status(204).end();
}
