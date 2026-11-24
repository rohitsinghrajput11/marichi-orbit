import express, { Router } from "express";
import * as controller from "./inbound-email.controller.js";

const router = Router();

router.post("/inbound-email", express.urlencoded({ extended: false, limit: "2mb" }), controller.inbound);

export default router;
