"use client";

import { Star } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { AuthCard } from "@/components/auth-card";
import { Button, ErrorText, Field, Spinner, Textarea, cn } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useApi } from "@/lib/use-api";

const LABELS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

export function FeedbackForm() {
  const token = useSearchParams().get("token") ?? "";
  const { data, error, loading } = useApi<{ project: { code: string; name: string }; milestone?: string; submitted: boolean }>(token ? `/public/feedback/${encodeURIComponent(token)}` : null);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [done, setDone] = useState(false);
  const action = useAction();

  if (!token || error) {
    return (
      <AuthCard title="Link not valid" subtitle={error ?? "This feedback link is missing its token."}>
        <Link href="/login" className="text-accent">
          Go to your portal
        </Link>
      </AuthCard>
    );
  }
  if (loading || !data) {
    return (
      <AuthCard title="Loading…">
        <Spinner />
      </AuthCard>
    );
  }
  if (done || data.submitted) {
    return (
      <AuthCard title="Thank you!" subtitle="Your feedback helps us do better work for you.">
        <Link href="/login" className="text-accent">
          Open your client portal
        </Link>
      </AuthCard>
    );
  }

  const shown = hover || rating;
  const submit = () =>
    action.run(async () => {
      await api(`/public/feedback/${encodeURIComponent(token)}`, { body: { rating, comment: comment.trim() || undefined } });
      setDone(true);
    });

  return (
    <AuthCard title="How did we do?" subtitle={`${data.project.code} · ${data.milestone ?? data.project.name}`}>
      <div className="space-y-5">
        <div className="flex flex-col items-center gap-2">
          <div className="flex gap-1.5" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" aria-label={`${n} star${n === 1 ? "" : "s"}`} className="cursor-pointer p-0.5 transition-transform hover:scale-110" onMouseEnter={() => setHover(n)} onClick={() => setRating(n)}>
                <Star className={cn("size-9", n <= shown ? "fill-amber-400 text-amber-400" : "text-border-strong")} />
              </button>
            ))}
          </div>
          <span className="h-5 text-sm font-medium text-muted">{LABELS[shown]}</span>
        </div>
        <Field label="Anything you'd like to add? (optional)">
          <Textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What went well, what could be better…" />
        </Field>
        <ErrorText error={action.error} />
        <Button variant="accent" className="w-full" disabled={!rating || action.busy} onClick={submit}>
          {action.busy ? "Sending…" : "Send feedback"}
        </Button>
      </div>
    </AuthCard>
  );
}
