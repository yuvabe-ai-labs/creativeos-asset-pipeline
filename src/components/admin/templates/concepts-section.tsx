import Link from "next/link";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";
import type { TemplateCategory, TemplateConcept } from "@/lib/templates/schema";
import { ConceptCard } from "./concept-card";

/** Set up 3, from the category's side: its concepts, and the way to add one from a video. */
export function ConceptsSection({ category, concepts }: { category: TemplateCategory; concepts: TemplateConcept[] }) {
  const count = concepts.length === 1 ? "1 concept" : `${concepts.length} concepts`;
  return (
    <section className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl font-semibold">Concepts</h2>
        <span className="text-[0.8125rem] text-muted-foreground">
          {concepts.length > 0 ? `${count}, each from a video` : "No concepts yet. Each one is added from a video."}
        </span>
      </div>
      <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        {concepts.map((c) => <ConceptCard key={c.id} concept={c} />)}
        <Link
          href={`${TEMPLATES_PAGE}/${category.id}/concepts/new`}
          className="flex min-h-[150px] flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed border-primary/40 p-3 text-center font-semibold text-primary transition-colors duration-200 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          + Add a concept from a video
          <span className="text-[0.8125rem] font-normal text-muted-foreground">Upload a video or paste a Pinterest or Instagram link; the app drafts the concept for you to check.</span>
        </Link>
      </div>
    </section>
  );
}
