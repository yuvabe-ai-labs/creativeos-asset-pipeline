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
    <>
      <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3">
        <p className="min-w-0 flex-1 basis-80">
          <span className="font-semibold">Drafted from the video.</span>{" "}
          Check each part and correct anything wrong. Nothing is saved until you press Save concept. Every shot needs its label, its job and its &quot;Kept in every reel&quot; row before it can be saved.
        </p>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onDraftAgain}>Draft again</Button>
      </div>
      {warning && (
        <div role="status" className="flex items-start gap-2.5 rounded-xl border border-warning/50 bg-warning/10 px-4 py-3">
          <TriangleAlert className="mt-0.5 size-[18px] shrink-0 text-warning-text" strokeWidth={1.5} aria-hidden />
          <p>{warning}</p>
        </div>
      )}
    </>
  );
}
