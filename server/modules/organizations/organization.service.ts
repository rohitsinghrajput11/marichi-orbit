import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { recordAudit } from "../audit/audit.service.js";
import { CHAT_EVENTS, maskWebhook, sendToChat, validWebhook } from "../notifications/chat.js";
import { authorize } from "../roles/authorization.service.js";
import { Organization } from "./organization.model.js";

const SECURITY_FIELDS = ["sessionIdleTimeoutMinutes", "mfaRequiredRoles"];
const DELEGATION_FIELDS = ["orgAdminCanManageRoles", "orgAdminCanViewBudgets"];
const INVOICE_FIELDS = ["invoiceDetails"];
const GENERAL_FIELDS = [
  "chatNotifications",
  "brandColor",
  "name",
  "description",
  "logoUrl",
  "timeZone",
  "currency",
  "workingDays",
  "holidays",
  "budgetAlertThresholds",
  "crApprovalLimits",
  "executiveCrThreshold",
  "requireSubtasksDoneForDone",
  "requireAcceptanceCriteriaForDone",
  "customFields",
];

function present(org: any) {
  const chat = org.chatNotifications ?? {};
  const { logo, ...rest } = org;
  return {
    ...rest,
    hasLogo: !!logo?.contentType,
    logoUpdatedAt: logo?.updatedAt,
    chatNotifications: { events: chat.events ?? [], slackWebhookUrl: maskWebhook(chat.slackWebhookUrl), teamsWebhookUrl: maskWebhook(chat.teamsWebhookUrl), slackConfigured: !!chat.slackWebhookUrl, teamsConfigured: !!chat.teamsWebhookUrl, availableEvents: CHAT_EVENTS },
  };
}

export async function getOrganization(user: AuthUser) {
  await authorize(user, "org.settings.view");
  const org = await Organization.findById(user.orgId).lean();
  if (!org) throw new HttpError(404, "Organization not found");
  return present(org);
}

function applyChat(org: any, data: any) {
  const current = org.chatNotifications ?? {};
  const next: any = { slackWebhookUrl: current.slackWebhookUrl, teamsWebhookUrl: current.teamsWebhookUrl, events: current.events ?? [] };
  for (const [field, kind] of [["slackWebhookUrl", "slack"], ["teamsWebhookUrl", "teams"]] as const) {
    const value = data[field];
    if (value === undefined || (typeof value === "string" && value.startsWith("…"))) continue;
    if (!value) next[field] = undefined;
    else if (!validWebhook(kind, value)) throw new HttpError(400, kind === "slack" ? "Use a Slack incoming webhook URL (https://hooks.slack.com/...)" : "Use a Microsoft Teams incoming webhook or workflow URL");
    else next[field] = value;
  }
  if (data.events) {
    const unknown = data.events.filter((e: string) => !(CHAT_EVENTS as readonly string[]).includes(e));
    if (unknown.length) throw new HttpError(400, `Unknown events: ${unknown.join(", ")}`);
    next.events = data.events;
  }
  org.set("chatNotifications", next);
}

export async function testChat(user: AuthUser) {
  await authorize(user, "org.settings.manage");
  const org = await Organization.findById(user.orgId).lean();
  const chat = org?.chatNotifications;
  if (!chat?.slackWebhookUrl && !chat?.teamsWebhookUrl) throw new HttpError(422, "Add a Slack or Teams webhook first");
  return sendToChat(chat!, `Test message from Marichi Orbit for ${org!.name}. Notifications are connected.`, process.env.APP_BASE_URL ?? "http://localhost:3000");
}

export async function updateOrganization(user: AuthUser, data: Record<string, any>) {
  const org = await Organization.findById(user.orgId);
  if (!org) throw new HttpError(404, "Organization not found");

  const touchesSecurity = SECURITY_FIELDS.some((f) => data[f] !== undefined);
  const touchesDelegation = DELEGATION_FIELDS.some((f) => data[f] !== undefined);
  const touchesGeneral = GENERAL_FIELDS.some((f) => data[f] !== undefined);

  if (touchesSecurity) await authorize(user, "org.sso.manage");
  if (touchesDelegation) await authorize(user, "org.billing.manage");
  if (touchesGeneral) await authorize(user, "org.settings.manage");
  if (INVOICE_FIELDS.some((f) => data[f] !== undefined)) await authorize(user, "invoice.export");

  const before = org.toObject();
  for (const field of [...GENERAL_FIELDS, ...SECURITY_FIELDS, ...DELEGATION_FIELDS, ...INVOICE_FIELDS]) {
    if (data[field] === undefined) continue;
    if (field === "chatNotifications") applyChat(org, data[field]);
    else org.set(field, data[field]);
  }
  await org.save();
  await recordAudit({
    user,
    action: touchesSecurity ? "org.security_updated" : "org.settings_updated",
    entityType: "Organization",
    entityId: org._id,
    before,
    after: org.toObject(),
  });
  return present(org.toObject());
}
