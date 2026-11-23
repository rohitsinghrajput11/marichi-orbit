"use client";

import { MessageSquare } from "lucide-react";
import { useState } from "react";
import { Button, Card, ErrorText, Field, Input, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";

type Chat = { slackWebhookUrl: string; teamsWebhookUrl: string; slackConfigured: boolean; teamsConfigured: boolean; events: string[]; availableEvents: string[] };

const LABELS: Record<string, string> = {
  work_item_completed: "Client task completed",
  deliverable_submitted: "Deliverable sent to client",
  deliverable_accepted: "Client approved a deliverable",
  deliverable_rejected: "Client requested changes",
  cr_update: "Change request updates",
  budget_threshold: "Budget threshold reached",
  billing_milestone_ready: "Billing milestone ready to invoice",
  health_alert: "Project became at risk / off track",
  timesheet_submitted: "Timesheet submitted for approval",
};

function ChatForm({ chat, onSaved }: { chat: Chat; onSaved: () => void }) {
  const [slack, setSlack] = useState("");
  const [teams, setTeams] = useState("");
  const [events, setEvents] = useState<string[]>(chat.events);
  const [notice, setNotice] = useState<string | null>(null);
  const action = useAction();

  const save = (extra: Record<string, unknown> = {}) =>
    action.run(async () => {
      await api("/organizations/current", { method: "PATCH", body: { chatNotifications: { events, ...(slack ? { slackWebhookUrl: slack } : {}), ...(teams ? { teamsWebhookUrl: teams } : {}), ...extra } } });
      setSlack("");
      setTeams("");
      setNotice("Saved");
      onSaved();
    });

  const test = () =>
    action.run(async () => {
      const res = await api<Record<string, string>>("/organizations/current/chat-test", { method: "POST" });
      setNotice(Object.entries(res).map(([k, v]) => `${k === "slack" ? "Slack" : "Teams"}: ${v === "sent" ? "test message sent ✓" : v}`).join(" · "));
    });

  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
          <MessageSquare className="size-4.5" />
        </div>
        <div>
          <h2 className="font-semibold">Slack & Microsoft Teams</h2>
          <p className="mt-0.5 text-xs text-muted">Post important project events to a team channel. Messages show the same title as the in-app notification and a link back to Orbit.</p>
        </div>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <Field label="Slack incoming webhook URL" hint={chat.slackConfigured ? `Connected (${chat.slackWebhookUrl}). Paste a new URL to replace it.` : "Slack → Apps → Incoming Webhooks → Add to channel"}>
          <Input type="url" value={slack} onChange={(e) => setSlack(e.target.value)} placeholder="https://hooks.slack.com/services/…" />
        </Field>
        <Field label="Microsoft Teams webhook URL" hint={chat.teamsConfigured ? `Connected (${chat.teamsWebhookUrl}). Paste a new URL to replace it.` : "Teams channel → Workflows → Post to a channel when a webhook request is received"}>
          <Input type="url" value={teams} onChange={(e) => setTeams(e.target.value)} placeholder="https://….webhook.office.com/…" />
        </Field>
      </div>

      <div className="mt-5">
        <div className="mb-2 text-xs font-medium text-muted">Send these events</div>
        <div className="grid gap-2 sm:grid-cols-2">
          {chat.availableEvents.map((e) => (
            <label key={e} className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={events.includes(e)} onChange={(ev) => setEvents(ev.target.checked ? [...events, e] : events.filter((x) => x !== e))} />
              {LABELS[e] ?? e}
            </label>
          ))}
        </div>
      </div>

      <ErrorText error={action.error} />
      {notice && <p className="mt-3 text-xs font-medium text-emerald-600 dark:text-emerald-300">{notice}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-border pt-4">
        {chat.slackConfigured && (
          <Button variant="ghost" className="text-danger" disabled={action.busy} onClick={() => confirm("Disconnect Slack?") && save({ slackWebhookUrl: null })}>
            Disconnect Slack
          </Button>
        )}
        {chat.teamsConfigured && (
          <Button variant="ghost" className="text-danger" disabled={action.busy} onClick={() => confirm("Disconnect Teams?") && save({ teamsWebhookUrl: null })}>
            Disconnect Teams
          </Button>
        )}
        {(chat.slackConfigured || chat.teamsConfigured) && (
          <Button variant="secondary" disabled={action.busy} onClick={test}>
            Send test message
          </Button>
        )}
        <Button variant="accent" disabled={action.busy} onClick={() => save()}>
          {action.busy ? "Saving…" : "Save"}
        </Button>
      </div>
    </Card>
  );
}

export function ChatSettings() {
  const { data, error, loading, reload } = useApi<{ chatNotifications: Chat }>("/organizations/current");
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorText error={error} />;
  if (!data) return null;
  return <ChatForm key={JSON.stringify(data.chatNotifications)} chat={data.chatNotifications} onSaved={reload} />;
}
