"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

/** In place of the kinds and models when they fail to load: a failed load never reads as no models. */
export function ModelsLoadFailed() {
  const router = useRouter();
  return (
    <div className="flex flex-col items-start gap-3 p-5 lg:col-span-2 lg:border-r">
      <p className="text-sm font-semibold">The models couldn&apos;t be loaded.</p>
      <p className="text-sm text-muted-foreground">Nothing has changed. Try again in a moment.</p>
      <Button variant="outline" size="sm" onClick={() => router.refresh()}>
        Try again
      </Button>
    </div>
  );
}
