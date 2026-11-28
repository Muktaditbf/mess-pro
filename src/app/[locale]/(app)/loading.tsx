import { PageSkeleton } from "@/components/page-skeleton";

// Shown at once when a dock link is tapped, while the next page's data loads.
export default function Loading() {
  return <PageSkeleton />;
}
