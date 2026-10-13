import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { SearchResults } from "./search-results";

export default function SearchPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <SearchResults />
    </Suspense>
  );
}
