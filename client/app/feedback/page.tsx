import { Suspense } from "react";
import { FeedbackForm } from "./feedback-form";

export default function FeedbackPage() {
  return (
    <Suspense>
      <FeedbackForm />
    </Suspense>
  );
}
