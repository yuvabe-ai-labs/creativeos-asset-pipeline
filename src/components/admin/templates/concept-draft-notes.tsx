import { TriangleAlert } from "lucide-react";
import { placesWarning } from "@/lib/templates/draft/view";
import { Button } from "@/components/ui/button";

/** Above a form a draft has filled: that it is a draft, and a warning when the video is filmed in
 *  more than one place (a reel uses one). */
export function ConceptDraftNotes({ places, busy, onDraftAgain }: {
  places: string[];
  busy: boolean;
  onDraftAgain: () => void;
}) {
  const warning = placesWarning(places);
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-muted/40 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>
          <span className="font-semibold">Drafted from the video.</span>{" "}
          Check each part and correct anything wrong. Nothing is saved until you press Save concept.
        </p>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onDraftAgain}>Draft again</Button>
      </div>
      {warning && (
        <p className="flex items-start gap-2 text-warning-text">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
          {warning}
        </p>
      )}
    </div>
  );
}
