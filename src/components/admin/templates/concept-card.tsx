import Link from "next/link";
import { Play } from "lucide-react";
import { conceptSummary } from "@/lib/admin/templates-page";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";
import type { TemplateConcept } from "@/lib/templates/schema";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

/** One concept on its category's page: its video, what it is, and Edit, which opens it. */
export function ConceptCard({ concept }: { concept: TemplateConcept }) {
  return (
    <div className="flex gap-3.5 rounded-xl border bg-card p-3.5 shadow-card">
      <span className="relative flex h-[110px] w-[68px] flex-none items-center justify-center overflow-hidden rounded-lg bg-foreground text-background">
        {concept.clipUrl ? (
          <>
            <video src={concept.clipUrl} muted playsInline preload="metadata" className="absolute inset-0 size-full object-cover" />
            <Play className="relative size-[1.125rem] drop-shadow" strokeWidth={1.5} aria-hidden />
          </>
        ) : (
          <span className="px-1 text-center text-[0.6875rem]">No video yet</span>
        )}
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex items-center gap-2">
          <span className="font-semibold">{concept.name}</span>
          {!concept.active && <Badge variant="outline">Off</Badge>}
        </span>
        {/* Which products it is offered for: the first thing to read after its name. */}
        <span className="mb-1 flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-foreground">Suits</span>
          {(concept.productTypes.length ? concept.productTypes : ["All types"]).map((type) => (
            <Badge key={type}>{type}</Badge>
          ))}
        </span>
        <span className="text-[0.8125rem] text-muted-foreground">{concept.idea}</span>
        <span className="text-xs text-muted-foreground">{conceptSummary(concept)}</span>
        <Button
          variant="outline"
          size="sm"
          nativeButton={false}
          className="mt-1 h-7 self-start px-2.5 text-[0.8125rem] font-semibold"
          render={<Link href={`${TEMPLATES_PAGE}/${concept.categoryId}/concepts/${concept.id}`} aria-label={`Edit ${concept.name}`} />}
        >
          Edit
        </Button>
      </div>
    </div>
  );
}
