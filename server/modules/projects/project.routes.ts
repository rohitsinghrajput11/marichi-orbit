import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./project.controller.js";
import * as schema from "./project.validation.js";

const router = Router();

router.use(requireAuth);

router.get("/", validate(schema.listProjectsSchema, "query"), controller.listProjects);
router.post("/", validate(schema.createProjectSchema), controller.createProject);
router.get("/custom-fields", validate(schema.customFieldDefsSchema, "query"), controller.listCustomFieldDefs);
router.get("/:projectId", controller.getProject);
router.patch("/:projectId", validate(schema.updateProjectSchema), controller.updateProject);
router.delete("/:projectId", controller.deleteProject);
router.post("/:projectId/change-type", validate(schema.changeTypeSchema), controller.changeType);
router.post("/:projectId/archive", controller.archiveProject);
router.post("/:projectId/unarchive", controller.unarchiveProject);
router.post("/:projectId/clone", validate(schema.cloneProjectSchema), controller.cloneProject);
router.get("/:projectId/roadmap", controller.getRoadmap);
router.get("/:projectId/members", controller.listMembers);
router.post("/:projectId/members", validate(schema.addMemberSchema), controller.addMember);
router.post("/:projectId/assign-team", controller.assignTeam);
router.delete("/:projectId/members/:bindingId", controller.removeMember);

export default router;
