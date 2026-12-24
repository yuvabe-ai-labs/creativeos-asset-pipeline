"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AgenciesState } from "@/components/admin/agencies/agencies-state";
import { adminPageClass } from "@/components/admin/admin-page";

// A failed load never reads as "no categories yet" (performance rule 13). unstable_retry fetches
// the server-rendered page again. Also covers a category's and a concept's page below it.
export default function TemplatesError({ error, unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className={adminPageClass("wide")}>
      <h1 className="font-display mb-5 text-2xl font-semibold tracking-tight">Templates</h1>
      <div className="rounded-xl border bg-card shadow-card">
        <AgenciesState
          title="Couldn't load templates"
          actions={
            <Button variant="outline" onClick={() => unstable_retry()}>
              <RefreshCw strokeWidth={1.5} />
              Try again
            </Button>
          }
        >
          Nothing has changed. Try again in a moment.
        </AgenciesState>
      </div>
    </main>
  );
}
