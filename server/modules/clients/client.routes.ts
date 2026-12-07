import { Router } from "express";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as controller from "./client.controller.js";
import * as schema from "./client.validation.js";

const router = Router();

router.use(requireAuth);

router.get("/", validate(schema.listClientsSchema, "query"), controller.listClients);
router.post("/", validate(schema.createClientSchema), controller.createClient);
router.post("/send-invites", controller.sendPendingInvites);
router.get("/:clientId/users", controller.listClientUsers);
router.get("/:clientId", controller.getClient);
router.post("/:clientId/send-invite", controller.sendClientInvite);
router.patch("/:clientId", validate(schema.updateClientSchema), controller.updateClient);
router.post("/:clientId/deactivate", controller.deactivateClient);
router.post("/:clientId/contracts", validate(schema.createContractSchema), controller.addContract);
router.patch("/:clientId/contracts/:contractId", validate(schema.updateContractSchema), controller.updateContract);
router.delete("/:clientId/contracts/:contractId", controller.removeContract);

export default router;
