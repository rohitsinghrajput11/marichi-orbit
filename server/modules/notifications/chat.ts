import { Organization } from "../organizations/organization.model.js";

export const CHAT_EVENTS = [
  "work_item_completed",
  "deliverable_submitted",
  "deliverable_accepted",
  "deliverable_rejected",
  "cr_update",
  "budget_threshold",
  "billing_milestone_ready",
  "health_alert",
  "timesheet_submitted",
] as const;

const HOSTS = {
  slack: [/^hooks\.slack\.com$/],
  teams: [/\.webhook\.office\.com$/, /\.logic\.azure\.com$/, /\.environment\.api\.powerplatform\.com$/],
};

export function validWebhook(kind: "slack" | "teams", value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && HOSTS[kind].some((h) => h.test(url.hostname));
  } catch {
    return false;
  }
}

export const maskWebhook = (value?: string | null) => (value ? `…${value.slice(-6)}` : "");

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Webhook returned ${res.status}`);
}

export async function sendToChat(chat: { slackWebhookUrl?: string | null; teamsWebhookUrl?: string | null }, title: string, link?: string) {
  const text = link ? `${title}\n${link}` : title;
  const results: Record<string, string> = {};
  if (chat.slackWebhookUrl) {
    await post(chat.slackWebhookUrl, { text: link ? `${title}\n<${link}|Open in Marichi Orbit>` : title })
      .then(() => (results.slack = "sent"))
      .catch((err) => (results.slack = err.message));
  }
  if (chat.teamsWebhookUrl) {
    await post(chat.teamsWebhookUrl, { text })
      .then(() => (results.teams = "sent"))
      .catch((err) => (results.teams = err.message));
  }
  return results;
}

export async function postToChat(orgId: any, type: string, title: string, link?: string) {
  if (!(CHAT_EVENTS as readonly string[]).includes(type)) return;
  const org = await Organization.findById(orgId).select("chatNotifications").lean();
  const chat = org?.chatNotifications;
  if (!chat || (!chat.slackWebhookUrl && !chat.teamsWebhookUrl) || !(chat.events ?? []).includes(type)) return;
  const results = await sendToChat(chat, title, link);
  for (const [kind, status] of Object.entries(results)) if (status !== "sent") console.error(`Chat notification to ${kind} failed: ${status}`);
}
