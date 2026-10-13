import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { ProjectView } from "./project-view";

export default function Page(props: PageProps<"/projects/[id]">) {
  return (
    <Suspense fallback={<Spinner />}>
      <ProjectView params={props.params} />
    </Suspense>
  );
}
