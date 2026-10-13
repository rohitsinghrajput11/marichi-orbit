import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./issue.controller.js";
import * as schema from "./issue.validation.js";

const router = Router();

router.get("/projects/:projectId/issues", requireAuth, validate(schema.listIssuesSchema, "query"), controller.listIssues);
router.post("/projects/:projectId/issues", requireAuth, validate(schema.createIssueSchema), controller.createIssue);
router.patch("/issues/:issueId", requireAuth, validate(schema.updateIssueSchema), controller.updateIssue);
router.delete("/issues/:issueId", requireAuth, controller.deleteIssue);

export default router;
