import Link from "next/link";
import { conceptChanges, conceptSummary } from "@/lib/admin/templates-page";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";
import type { ScaffoldField, TemplateConcept } from "@/lib/templates/schema";
import { Badge } from "@/components/ui/badge";

/** One concept on its category's page: its video (or, until it has one, its idea in the video's
 *  place), what it is and what its ideas change. Opens the concept. */
export function ConceptCard({ concept, fields }: { concept: TemplateConcept; fields: ScaffoldField[] }) {
  return (
    <Link
      href={`${TEMPLATES_PAGE}/${concept.categoryId}/concepts/${concept.id}`}
      className="flex gap-4 rounded-xl border bg-card p-4 shadow-card transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex aspect-[9/16] w-20 flex-none items-center justify-center overflow-hidden rounded-lg border bg-muted/50">
        {concept.clipUrl ? (
          <video src={concept.clipUrl} muted playsInline preload="metadata" className="size-full object-cover" />
        ) : (
          <span className="px-1.5 text-center text-xs text-muted-foreground">No video yet</span>
        )}
      </span>
      <span className="flex min-w-0 flex-col gap-1 text-sm">
        <span className="flex items-center gap-2">
          <span className="font-semibold text-foreground">{concept.name}</span>
          {!concept.active && <Badge variant="outline">Off</Badge>}
        </span>
        <span className="text-muted-foreground">{concept.idea}</span>
        <span className="text-muted-foreground">{conceptSummary(concept)}</span>
        <span className="text-muted-foreground">Suits: {concept.productTypes.length ? concept.productTypes.join(", ") : "all types"}</span>
        <span className="text-muted-foreground">{conceptChanges(concept, fields)}</span>
      </span>
    </Link>
  );
}
