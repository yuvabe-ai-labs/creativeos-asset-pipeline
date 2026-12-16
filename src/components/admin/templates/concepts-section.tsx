import Link from "next/link";
import { Video } from "lucide-react";
import { conceptsSummary } from "@/lib/admin/templates-page";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";
import { variableFields } from "@/lib/templates/fields";
import type { TemplateCategory, TemplateConcept } from "@/lib/templates/schema";
import { AgenciesState } from "@/components/admin/agencies/agencies-state";
import { ConceptCard } from "./concept-card";

/** Set up 3, from the category's side: its concepts, and the way to add one from a video. Shows
 *  what is saved, so a concept can be added only once the saved list has a variable for it to use. */
export function ConceptsSection({ category, concepts }: { category: TemplateCategory; concepts: TemplateConcept[] }) {
  const canAdd = variableFields(category.fields).length > 0;
  return (
    <section className="rounded-xl border bg-card p-5 shadow-card">
      <div className="mb-4 flex flex-col gap-0.5">
        <h2 className="font-semibold">Concepts</h2>
        {concepts.length > 0 && <span className="text-sm text-muted-foreground">{conceptsSummary(concepts.length, concepts.filter((c) => c.clipUrl).length)}</span>}
      </div>
      {!canAdd && concepts.length === 0 ? (
        <AgenciesState title="No concepts yet">Finish the list above first. Concepts use the variables in it.</AgenciesState>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {concepts.map((c) => <ConceptCard key={c.id} concept={c} fields={category.fields} />)}
          {canAdd && (
            <Link
              href={`${TEMPLATES_PAGE}/${category.id}/concepts/new`}
              className="flex min-h-28 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-primary/40 p-4 text-center text-primary transition-colors duration-200 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Video className="size-5" strokeWidth={1.5} />
              <span className="text-sm font-semibold">Add a concept from a video</span>
              <span className="text-xs text-muted-foreground">Upload one video; the app drafts the concept for you to check.</span>
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
