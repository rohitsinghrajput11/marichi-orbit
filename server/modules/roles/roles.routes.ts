import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./roles.controller.js";
import * as schema from "./roles.validation.js";
import * as adminController from "../admin/admin.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/overview", adminController.overview);

router.get("/roles", controller.listRoles);
router.post("/roles", validate(schema.createRoleSchema), controller.createRole);
router.get("/roles/:roleId", controller.getRole);
router.patch("/roles/:roleId", validate(schema.updateRoleSchema), controller.updateRole);
router.post("/roles/:roleId/approve", controller.approveRole);
router.delete("/roles/:roleId", controller.retireRole);
router.get("/permissions", controller.listPermissions);
router.get("/role-bindings", validate(schema.listBindingsSchema, "query"), controller.listBindings);
router.post("/role-bindings", validate(schema.grantBindingSchema), controller.grantBinding);
router.post("/role-bindings/:bindingId/approve", controller.approveBinding);
router.post("/role-bindings/:bindingId/revoke", validate(schema.revokeBindingSchema), controller.revokeBinding);
router.get("/field-policies", controller.listFieldPolicies);
router.get("/sod-rules", controller.listSodRules);
router.get("/explain-access", validate(schema.explainSchema, "query"), controller.explain);
router.get("/my-permissions", controller.myPermissions);

export default router;
