"use client";

import { ErrorView } from "@/components/error-view";

// Inside the app shell, so the dock stays and people can move on to another page.
export default function AppError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return <ErrorView error={error} retry={retry} />;
}
