import { parsePinUrl } from "@/lib/templates/pull/pin";
import type { ConceptSource } from "@/lib/templates/schema";
import { Badge } from "@/components/ui/badge";

/** Where a concept's clip is from, kept for reference. The link is made only of a real pin link,
 *  never of whatever string is stored. */
export function ConceptSourceNote({ source }: { source: ConceptSource }) {
  const pin = parsePinUrl(source.url);
  const words = source.title || source.description;
  return (
    <div className="flex flex-col gap-2 text-xs text-muted-foreground">
      {pin && (
        <p>
          From{" "}
          <a href={pin.href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-foreground">the pin on Pinterest</a>
        </p>
      )}
      {source.by && <p>Posted by {source.by}</p>}
      {words && (
        <div className="flex flex-col gap-1 rounded-lg border bg-muted/50 p-2">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-foreground">The pin&apos;s own words</span>
            <Badge variant="outline">Not used</Badge>
          </div>
          {source.title && <p className="break-words">{source.title}</p>}
          {source.description && <p className="break-words">{source.description}</p>}
          <p>Kept with the concept for reference. The app does not read them and no reel uses them.</p>
        </div>
      )}
    </div>
  );
}
