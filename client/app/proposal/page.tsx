import { Suspense } from "react";
import { ProposalView } from "./proposal-view";

export default function ProposalPage() {
  return (
    <Suspense>
      <ProposalView />
    </Suspense>
  );
}
