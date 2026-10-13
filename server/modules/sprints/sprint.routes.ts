import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./sprint.controller.js";
import * as schema from "./sprint.validation.js";

const router = Router();

router.get("/projects/:projectId/sprints", requireAuth, controller.listSprints);
router.post("/projects/:projectId/sprints", requireAuth, validate(schema.createSprintSchema), controller.createSprint);
router.get("/projects/:projectId/velocity", requireAuth, controller.getVelocity);
router.patch("/sprints/:sprintId", requireAuth, validate(schema.updateSprintSchema), controller.updateSprint);
router.post("/sprints/:sprintId/items", requireAuth, validate(schema.itemsSchema), controller.addItems);
router.delete("/sprints/:sprintId/items", requireAuth, validate(schema.itemsSchema), controller.removeItems);
router.post("/sprints/:sprintId/start", requireAuth, controller.startSprint);
router.post("/sprints/:sprintId/close", requireAuth, validate(schema.closeSprintSchema), controller.closeSprint);
router.get("/sprints/:sprintId/board", requireAuth, controller.getBoard);
router.get("/sprints/:sprintId/burndown", requireAuth, controller.getBurndown);

export default router;
