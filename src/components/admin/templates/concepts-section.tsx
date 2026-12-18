import Link from "next/link";
import { Video } from "lucide-react";
import { conceptsSummary } from "@/lib/admin/templates-page";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";
import type { TemplateCategory, TemplateConcept } from "@/lib/templates/schema";
import { ConceptCard } from "./concept-card";

/** Set up 3, from the category's side: its concepts, and the way to add one from a video. */
export function ConceptsSection({ category, concepts }: { category: TemplateCategory; concepts: TemplateConcept[] }) {
  return (
    <section className="rounded-xl border bg-card p-5 shadow-card">
      <div className="mb-4 flex flex-col gap-0.5">
        <h2 className="font-semibold">Concepts</h2>
        {concepts.length > 0 ? (
          <span className="text-sm text-muted-foreground">{conceptsSummary(concepts.length, concepts.filter((c) => c.clipUrl).length)}</span>
        ) : (
          <span className="text-sm text-muted-foreground">No concepts yet. Each one is added from a video.</span>
        )}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {concepts.map((c) => <ConceptCard key={c.id} concept={c} />)}
        <Link
          href={`${TEMPLATES_PAGE}/${category.id}/concepts/new`}
          className="flex min-h-28 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-primary/40 p-4 text-center text-primary transition-colors duration-200 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Video className="size-5" strokeWidth={1.5} />
          <span className="text-sm font-semibold">Add a concept from a video</span>
          <span className="text-xs text-muted-foreground">Upload one video or paste a Pinterest pin. The app drafts the concept for you to check.</span>
        </Link>
      </div>
    </section>
  );
}
