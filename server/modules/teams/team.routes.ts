import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./team.controller.js";
import * as schema from "./team.validation.js";

const router = Router();

router.use(requireAuth);

router.get("/", controller.listTeams);
router.post("/", validate(schema.createTeamSchema), controller.createTeam);
router.patch("/:teamId", validate(schema.updateTeamSchema), controller.updateTeam);
router.delete("/:teamId", controller.deleteTeam);

export default router;
