"use client";

import { AlertCircle, Mail, User as UserIcon } from "lucide-react";
import { useState } from "react";
import { Button, ErrorText, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import type { WorkItem } from "@/lib/types";

export type BlockerPayload = {
  blockedReason: string;
  blockedByUserId?: string;
  blockedByEmail?: string;
  blockedByName?: string;
};

export function BlockerModal(props: {
  open: boolean;
  item: WorkItem | null;
  members?: { _id: string; name: string; email?: string }[];
  onClose: () => void;
  onConfirm: (payload: BlockerPayload) => Promise<void> | void;
  busy?: boolean;
}) {
  if (!props.open || !props.item) return null;
  return <BlockerModalContent key={props.item._id} {...props} item={props.item} />;
}

function BlockerModalContent({
  open,
  item,
  members = [],
  onClose,
  onConfirm,
  busy,
}: {
  open: boolean;
  item: WorkItem;
  members?: { _id: string; name: string; email?: string }[];
  onClose: () => void;
  onConfirm: (payload: BlockerPayload) => Promise<void> | void;
  busy?: boolean;
}) {
  const [reason, setReason] = useState(() => item.blockedReason ?? "");
  const [selectedUserId, setSelectedUserId] = useState(() => item.blockedByUserId ?? "");
  const [email, setEmail] = useState(() => item.blockedByEmail ?? "");
  const [name, setName] = useState(() => item.blockedByName ?? "");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSelectMember = (userId: string) => {
    setSelectedUserId(userId);
    if (!userId || userId === "other") {
      return;
    }
    const found = members.find((m) => m._id === userId);
    if (found) {
      setName(found.name);
      if (found.email) setEmail(found.email);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError("Please describe what is blocking this task.");
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    try {
      setError(null);
      await onConfirm({
        blockedReason: reason.trim(),
        blockedByUserId: selectedUserId && selectedUserId !== "other" ? selectedUserId : undefined,
        blockedByEmail: email.trim() || undefined,
        blockedByName: name.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record blocker.");
    } finally {
      setSubmitting(false);
    }
  };

  const memberOptions = [
    { value: "", label: "Select team member who can unblock..." },
    ...members.map((m) => ({ value: m._id, label: m.email ? `${m.name} (${m.email})` : m.name })),
    { value: "other", label: "+ External person / Someone else" },
  ];

  return (
    <Modal open={open} onClose={onClose} title="Flag Task as Blocked" wide>
      <form onSubmit={handleSubmit} className="space-y-4 text-[13px]">
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5">
          <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-500" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-foreground">
              {item.key} · {item.title}
            </div>
            <p className="mt-0.5 text-xs text-muted">
              Flagging this task will notify the person responsible and email them directly so they can help resolve the blocker quickly.
            </p>
          </div>
        </div>

        <Field label="What is blocking this task?" hint="Explain the dependency, missing info, or technical obstacle">
          <Textarea
            autoFocus
            rows={3}
            placeholder="e.g. Waiting on API credentials from backend team, client approval on brand guidelines..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
            maxLength={1000}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Who can unblock this?">
            <Select
              value={selectedUserId}
              onChange={(e) => handleSelectMember(e.target.value)}
              options={memberOptions}
            />
          </Field>

          <Field label="Person's name" hint="Auto-filled or custom">
            <div className="relative">
              <UserIcon className="absolute left-2.5 top-2.5 size-4 text-muted pointer-events-none" />
              <Input
                className="pl-8"
                placeholder="e.g. Sarah Connor"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          </Field>
        </div>

        <Field
          label="Email address to notify"
          hint="We will send an action-required email to this address"
        >
          <div className="relative">
            <Mail className="absolute left-2.5 top-2.5 size-4 text-muted pointer-events-none" />
            <Input
              className="pl-8"
              type="email"
              placeholder="e.g. sarah@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </Field>

        <ErrorText error={error} />

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy || submitting}>
            Cancel
          </Button>
          <Button variant="danger" disabled={busy || submitting || !reason.trim()}>
            {busy ? "Sending notification…" : "Block Task & Send Email"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
