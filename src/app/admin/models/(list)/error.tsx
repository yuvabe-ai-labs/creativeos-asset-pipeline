"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

// A failed load must never read as no models. unstable_retry (not reset) fetches the
// server-rendered page again (Next 16 docs, file-conventions/error).
export default function ModelsError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm font-semibold">The models couldn&apos;t be loaded.</p>
      <p className="text-sm text-muted-foreground">Nothing has changed. Try again in a moment.</p>
      <Button variant="outline" size="sm" onClick={() => unstable_retry()}>
        Try again
      </Button>
    </div>
  );
}
