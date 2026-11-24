"use client";

import { BellRing, CalendarDays, Copy, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Card, ErrorText, Input, formatDateTime } from "@/components/ui";
import { api } from "@/lib/api";
import { currentSubscription, disablePush, enablePush, pushSupported, registerWorker } from "@/lib/push";
import { useAction, useApi } from "@/lib/use-api";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function Shell({ icon: Icon, title, text, children }: { icon: typeof CalendarDays; title: string; text: string; children: React.ReactNode }) {
  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
          <Icon className="size-4.5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{title}</h2>
          <p className="mt-0.5 text-xs text-muted">{text}</p>
          <div className="mt-4">{children}</div>
        </div>
      </div>
    </Card>
  );
}

function CalendarCard() {
  const status = useApi<{ active: boolean; createdAt?: string }>("/me/calendar");
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const action = useAction();

  const create = () =>
    action.run(async () => {
      if (status.data?.active && !confirm("Create a new link? The old link stops working and you'll need to add the new one to your calendar.")) return;
      const res = await api<{ url: string; path: string }>("/me/calendar", { method: "POST" });
      setUrl(`${window.location.origin}${res.path}`);
      setCopied(false);
      await status.reload();
    });

  const revoke = () =>
    action.run(async () => {
      if (!confirm("Stop syncing? Your calendar app will stop getting updates.")) return;
      await api("/me/calendar", { method: "DELETE" });
      setUrl(null);
      await status.reload();
    });

  return (
    <Shell icon={CalendarDays} title="Calendar sync" text="See your task due dates, the milestones you manage and leave in Google Calendar, Outlook or Apple Calendar. It updates automatically every few hours.">
      {url ? (
        <div className="space-y-3">
          <div className="flex gap-2">
            <Input readOnly value={url} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
            <Button
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(url);
                setCopied(true);
              }}
            >
              <Copy className="size-3.5" /> {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <p className="text-xs text-amber-700 dark:text-amber-300">Keep this link private. Anyone with it can see your task titles and dates. It is shown only once.</p>
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted">
            <li>
              <b className="text-foreground">Google Calendar:</b> Other calendars → + → From URL → paste.
            </li>
            <li>
              <b className="text-foreground">Outlook:</b> Add calendar → Subscribe from web → paste.
            </li>
            <li>
              <b className="text-foreground">iPhone / Mac:</b> Settings → Calendar → Accounts → Add Subscribed Calendar → paste.
            </li>
          </ul>
        </div>
      ) : status.data?.active ? (
        <p className="text-sm">Sync is on (link created {formatDateTime(status.data.createdAt)}). If you lost the link, create a new one.</p>
      ) : (
        <p className="text-sm text-muted">Sync is off.</p>
      )}
      <ErrorText error={action.error} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="accent" disabled={action.busy} onClick={create}>
          {status.data?.active ? "Create new link" : "Turn on calendar sync"}
        </Button>
        {status.data?.active && (
          <Button variant="ghost" className="text-danger" disabled={action.busy} onClick={revoke}>
            Turn off
          </Button>
        )}
      </div>
    </Shell>
  );
}

function PushCard() {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const action = useAction();

  useEffect(() => {
    const ok = pushSupported();
    const timer = window.setTimeout(() => setSupported(ok), 0);
    if (ok) currentSubscription().then((s) => setSubscribed(!!s));
    return () => window.clearTimeout(timer);
  }, []);

  if (supported === null) return null;

  return (
    <Shell icon={BellRing} title="Notifications on this device" text="Get a pop-up for mentions, new assignments and approvals, even when Orbit is closed. Turn it on separately on each phone or computer.">
      {!supported ? (
        <p className="text-sm text-muted">This browser doesn&apos;t support push notifications. On iPhone, first add Orbit to your Home Screen (below), then open it from there.</p>
      ) : (
        <>
          <p className="text-sm">{subscribed ? "On for this device." : "Off for this device."}</p>
          <ErrorText error={action.error} />
          {notice && <p className="mt-2 text-xs font-medium text-emerald-600 dark:text-emerald-300">{notice}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {subscribed ? (
              <>
                <Button variant="secondary" disabled={action.busy} onClick={() => action.run(async () => setNotice(`Sent to ${(await api<{ sent: number }>("/push/test", { method: "POST" })).sent} device(s)`))}>
                  Send test
                </Button>
                <Button
                  variant="ghost"
                  className="text-danger"
                  disabled={action.busy}
                  onClick={() =>
                    action.run(async () => {
                      await disablePush();
                      setSubscribed(false);
                    })
                  }
                >
                  Turn off
                </Button>
              </>
            ) : (
              <Button
                variant="accent"
                disabled={action.busy}
                onClick={() =>
                  action.run(async () => {
                    await enablePush();
                    setSubscribed(true);
                    setNotice("Done. You'll get notifications here.");
                  })
                }
              >
                Turn on notifications
              </Button>
            )}
          </div>
        </>
      )}
    </Shell>
  );
}

function InstallCard() {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [state, setState] = useState<{ standalone: boolean; ios: boolean } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setState({ standalone: window.matchMedia("(display-mode: standalone)").matches, ios: /iPad|iPhone|iPod/.test(navigator.userAgent) }), 0);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
    };
  }, []);

  if (!state) return null;

  return (
    <Shell icon={Smartphone} title="Install the app" text="Add Orbit to your phone's home screen or your computer's dock. It opens full screen like a normal app.">
      {state.standalone ? (
        <p className="text-sm">You&apos;re using the installed app. 🎉</p>
      ) : installEvent ? (
        <Button
          variant="accent"
          onClick={async () => {
            await installEvent.prompt();
            await installEvent.userChoice;
            setInstallEvent(null);
          }}
        >
          Install Orbit
        </Button>
      ) : state.ios ? (
        <p className="text-sm">In Safari, tap the Share button, then <b>Add to Home Screen</b>.</p>
      ) : (
        <p className="text-sm text-muted">Use your browser menu → <b>Install app</b> (Chrome, Edge) or <b>Add to Home Screen</b> (Android). The app must be opened over https.</p>
      )}
    </Shell>
  );
}

export function AppsSettings() {
  useEffect(() => {
    registerWorker();
  }, []);
  return (
    <div className="space-y-4">
      <CalendarCard />
      <PushCard />
      <InstallCard />
    </div>
  );
}
