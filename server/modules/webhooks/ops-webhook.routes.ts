import { Router } from "express";
import express from "express";
import { handleOpsWebhook } from "./ops-webhook.controller.js";

const router = Router();

router.post("/webhooks/ops", express.raw({ type: "*/*", limit: "1mb" }), handleOpsWebhook);

export default router;
