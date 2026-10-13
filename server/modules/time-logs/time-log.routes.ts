import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./time-log.controller.js";
import * as schema from "./time-log.validation.js";

const router = Router();

router.get("/time-logs", requireAuth, validate(schema.listTimeLogsSchema, "query"), controller.listMyTimeLogs);
router.post("/time-logs", requireAuth, validate(schema.createTimeLogSchema), controller.createTimeLog);
router.get("/time-logs/summary", requireAuth, validate(schema.listTimeLogsSchema, "query"), controller.mySummary);
router.get("/time-logs/timer", requireAuth, controller.getTimer);
router.post("/time-logs/timer/start", requireAuth, validate(schema.startTimerSchema), controller.startTimer);
router.post("/time-logs/timer/stop", requireAuth, validate(schema.stopTimerSchema), controller.stopTimer);
router.patch("/time-logs/:timeLogId", requireAuth, validate(schema.updateTimeLogSchema), controller.updateTimeLog);
router.delete("/time-logs/:timeLogId", requireAuth, controller.deleteTimeLog);
router.get("/projects/:projectId/time-logs", requireAuth, validate(schema.listTimeLogsSchema, "query"), controller.listProjectTimeLogs);
router.get("/projects/:projectId/time-summary", requireAuth, controller.projectSummary);

export default router;
