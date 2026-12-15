import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./work-item.controller.js";
import * as schema from "./work-item.validation.js";

export const projectWorkItemRoutes = Router({ mergeParams: true });

projectWorkItemRoutes.use(requireAuth);
projectWorkItemRoutes.get("/", validate(schema.listWorkItemsSchema, "query"), controller.listWorkItems);
projectWorkItemRoutes.post("/", validate(schema.createWorkItemSchema), controller.createWorkItem);
projectWorkItemRoutes.post("/bulk", validate(schema.bulkCreateSchema), controller.bulkCreate);
projectWorkItemRoutes.patch("/bulk", validate(schema.bulkUpdateSchema), controller.bulkUpdate);
projectWorkItemRoutes.post("/import", validate(schema.importSchema), controller.importCsv);
projectWorkItemRoutes.get("/overdue", controller.projectOverdue);
projectWorkItemRoutes.delete("/all", controller.deleteAllWorkItems);

const router = Router();

router.use(requireAuth);
router.get("/my-work", validate(schema.myWorkSchema, "query"), controller.myWork);
router.get("/overdue", controller.overdue);
router.get("/:workItemId", controller.getWorkItem);
router.patch("/:workItemId", validate(schema.updateWorkItemSchema), controller.updateWorkItem);
router.delete("/:workItemId", controller.deleteWorkItem);
router.post("/:workItemId/archive", controller.archiveWorkItem);
router.post("/:workItemId/restore", controller.restoreWorkItem);
router.post("/:workItemId/reschedule", validate(schema.rescheduleSchema), controller.reschedule);
router.post("/:workItemId/duplicate", controller.duplicateWorkItem);
router.post("/:workItemId/move", validate(schema.moveSchema), controller.moveWorkItem);
router.post("/:workItemId/watch", validate(schema.watchSchema), controller.watch);
router.post("/:workItemId/unwatch", validate(schema.watchSchema), controller.unwatch);
router.post("/:workItemId/dependencies", validate(schema.dependencySchema), controller.addDependency);
router.delete("/:workItemId/dependencies/:dependencyId", controller.removeDependency);
router.get("/:workItemId/history", controller.getHistory);
router.get("/:workItemId/activity", controller.getActivity);
router.post("/:workItemId/convert", validate(schema.convertSchema), controller.convert);

export default router;
