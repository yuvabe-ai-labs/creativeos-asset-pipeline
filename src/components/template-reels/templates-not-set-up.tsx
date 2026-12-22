import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

/** What a template page says when no kind of product is switched on (it is opened directly). */
export function TemplatesNotSetUp({ clientSlug }: { clientSlug: string }) {
  return (
    <EmptyState
      title="Reels from a template aren't set up yet"
      body="Once a kind of product is switched on in Admin › Templates, its reels can be made from a template here."
      action={<Button variant="outline" nativeButton={false} render={<Link href={`/clients/${clientSlug}/scripts`} />}>Back to Scripts</Button>}
    />
  );
}
