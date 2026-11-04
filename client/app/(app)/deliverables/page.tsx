"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card, Empty, ErrorText, Field, Modal, PageHeader, Spinner, Table, Td, Textarea, formatDate } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAction, useApi } from "@/lib/use-api";

type Pending = { _id: string; key: string; title: string; projectId: string; dueDate?: string };

export default function DeliverablesPage() {
  const { me } = useAuth();
  const { data, error, loading, reload } = useApi<Pending[]>("/deliverables/pending");
  const [deciding, setDeciding] = useState<{ item: Pending; decision: "accepted" | "rejected" } | null>(null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const action = useAction();
  const reviewer = !!me?.user.isExternal && !!me?.user.isClientAdmin;

  const decide = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deciding) return;
    setMessage(null);
    action.run(async () => {
      await api(`/deliverables/${deciding.item._id}/decision`, { body: { decision: deciding.decision, reason: reason.trim() || undefined } });
      setMessage(deciding.decision === "accepted" ? `${deciding.item.key} accepted.` : `${deciding.item.key} marked as rejected and returned to the team with your feedback.`);
      setDeciding(null);
      setReason("");
      await reload();
    });
  };

  return (
    <div>
      <PageHeader title="Deliverables" description={reviewer ? "Deliverables waiting for your review and sign-off." : "Deliverables submitted to clients and awaiting a decision."} />
      <ErrorText error={error} />
      {message && <div className="mb-4 rounded-md border border-success/30 bg-success/10 px-3 py-2 text-success">{message}</div>}
      {loading && !data ? (
        <Spinner />
      ) : !data?.length ? (
        <Card>
          <Empty text="No deliverables are waiting for review" />
        </Card>
      ) : (
        <Table head={reviewer ? ["Key", "Deliverable", "Due", ""] : ["Key", "Deliverable", "Due"]}>
          {data.map((d) => (
            <tr key={d._id}>
              <Td className="font-mono text-xs whitespace-nowrap">
                <Link href={`/work-items/${d._id}`} className="text-accent hover:underline">
                  {d.key}
                </Link>
              </Td>
              <Td>
                <Link href={`/work-items/${d._id}`} className="font-medium hover:underline">
                  {d.title}
                </Link>
              </Td>
              <Td className="text-muted whitespace-nowrap">{formatDate(d.dueDate)}</Td>
              {reviewer && (
                <Td className="text-right whitespace-nowrap">
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="danger" onClick={() => setDeciding({ item: d, decision: "rejected" })}>
                      Reject
                    </Button>
                    <Button size="sm" onClick={() => setDeciding({ item: d, decision: "accepted" })}>
                      Accept
                    </Button>
                  </div>
                </Td>
              )}
            </tr>
          ))}
        </Table>
      )}
      <Modal open={!!deciding} onClose={() => setDeciding(null)} title={deciding?.decision === "accepted" ? "Accept deliverable" : "Reject deliverable"}>
        {deciding && (
          <form onSubmit={decide} className="space-y-4">
            <div className="rounded-md bg-surface-2 px-3 py-2">
              <span className="font-mono text-accent">{deciding.item.key}</span> {deciding.item.title}
            </div>
            <Field label={deciding.decision === "rejected" ? "What needs to change?" : "Comments (optional)"}>
              <Textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} required={deciding.decision === "rejected"} maxLength={5000} />
            </Field>
            <ErrorText error={action.error} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setDeciding(null)}>
                Cancel
              </Button>
              <Button variant={deciding.decision === "rejected" ? "danger" : "primary"} disabled={action.busy || (deciding.decision === "rejected" && !reason.trim())}>
                {deciding.decision === "accepted" ? "Accept" : "Reject"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
