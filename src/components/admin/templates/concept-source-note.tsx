import { parseConceptLink } from "@/lib/templates/pull/link";
import type { ConceptSource } from "@/lib/templates/schema";

/** Where a concept's clip is from, kept for reference. The link is made only of a real pin link or
 *  Instagram reel link, never of whatever string is stored. */
export function ConceptSourceNote({ source }: { source: ConceptSource }) {
  const link = parseConceptLink(source.url);
  const href = link?.url.href;
  const words = source.title || source.description;
  return (
    <>
      {(href || source.by) && (
        <div className="flex min-w-0 flex-col gap-0.5 text-[0.8125rem]">
          <span className="text-xs font-semibold text-muted-foreground">From</span>
          {href && (
            <a href={href} target="_blank" rel="noopener noreferrer" className="truncate text-primary hover:underline">
              {href.replace(/^https?:\/\/(www\.)?/, "")}
            </a>
          )}
          {source.by && <span className="text-muted-foreground">Posted by {source.by}</span>}
        </div>
      )}
      {words && (
        <div className="flex flex-col gap-1 border-t pt-2.5 text-[0.8125rem] text-muted-foreground">
          <span className="flex items-center gap-1.5 text-xs font-semibold">
            The {link?.from === "reel" ? "reel" : "pin"}&apos;s own words
            <span className="rounded-full border bg-muted px-[7px] text-[0.6875rem]">Not used</span>
          </span>
          {source.title && <span className="break-words">{source.title}</span>}
          {source.description && <span className="break-words">{source.description}</span>}
          <span className="text-xs">Kept with the concept for reference. The app does not read them and no reel uses them.</span>
        </div>
      )}
    </>
  );
}
