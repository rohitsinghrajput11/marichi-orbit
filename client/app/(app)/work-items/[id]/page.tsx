import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { WorkItemView } from "./work-item-view";

export default function Page(props: PageProps<"/work-items/[id]">) {
  return (
    <Suspense fallback={<Spinner />}>
      <WorkItemView params={props.params} />
    </Suspense>
  );
}
