import type { StatusLine } from "@/lib/journey/thread/schema";
import { ThreadStatusLines } from "@/components/journey/thread-status-lines";
import { Button } from "@/components/ui/button";

/** What the reading of a video is doing (D514): finished steps stay, the current one moves. While
 *  it runs the admin can carry on by hand; when it failed they can try again. */
export function ConceptDraftStatus({ lines, live, onFillByHand, onTryAgain }: {
  lines: StatusLine[];
  live: boolean;
  onFillByHand?: () => void;
  onTryAgain?: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <ThreadStatusLines lines={lines} live />
      {live && (
        <p className="text-sm text-muted-foreground">
          Reading a video takes up to a minute. You can leave this page; the draft will be here when you come back.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {live && onFillByHand && <Button type="button" variant="outline" size="sm" onClick={onFillByHand}>Fill it in by hand</Button>}
        {!live && onTryAgain && <Button type="button" variant="outline" size="sm" onClick={onTryAgain}>Try again</Button>}
      </div>
    </div>
  );
}
