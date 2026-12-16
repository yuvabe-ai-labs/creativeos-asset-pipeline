import Link from "next/link";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";
import type { TemplateCategory } from "@/lib/templates/schema";
import { Button } from "@/components/ui/button";

/** Above a form a draft has filled: that it is a draft, and what the video turns on that the
 *  category has no variable for (the draft never invents one). */
export function ConceptDraftNotes({ category, notCovered, busy, onDraftAgain }: {
  category: Pick<TemplateCategory, "id" | "name">;
  notCovered: string[];
  busy: boolean;
  onDraftAgain: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-muted/40 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>
          <span className="font-semibold">Drafted from the video.</span>{" "}
          Check each part and correct anything wrong. Nothing is saved until you press Save concept.
        </p>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onDraftAgain}>Draft again</Button>
      </div>
      {notCovered.length > 0 && (
        <div className="flex flex-col gap-1 text-muted-foreground">
          {notCovered.map((item) => (
            <p key={item}>The video also turns on {item}. {category.name} has no variable for it.</p>
          ))}
          <Link href={`${TEMPLATES_PAGE}/${category.id}`} className="self-start font-medium text-primary underline-offset-4 hover:underline">
            Add a field to {category.name}
          </Link>
        </div>
      )}
    </div>
  );
}
