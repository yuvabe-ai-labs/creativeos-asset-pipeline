import { pulledFacts } from "@/lib/templates/pull/view";
import type { PulledClip } from "@/lib/templates/pull/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

/** What the app got for a concept's video, shown before anything is read. The pin's or reel's own
 *  words are listed but marked Not used. */
export function ConceptClipCheck({ pulled, busy, onRead, onAnother }: { pulled: PulledClip; busy: boolean; onRead: () => void; onAnother: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-xl font-semibold">Is this the right video?</h2>
        <p className="text-sm text-muted-foreground">Play it on the left. This is what the app got. Nothing has been read yet.</p>
      </div>
      <dl className="grid grid-cols-[130px_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
        {pulledFacts(pulled).map((fact) => (
          <div key={fact.label} className="col-span-2 grid grid-cols-subgrid items-baseline">
            <dt className="text-muted-foreground">{fact.label}</dt>
            <dd className="flex min-w-0 flex-wrap items-baseline gap-2">
              <span className="min-w-0 break-words">{fact.value}</span>
              {fact.unused && <Badge variant="outline">Not used</Badge>}
            </dd>
          </div>
        ))}
      </dl>
      <p className="rounded-lg bg-muted/60 px-3 py-2 text-[0.8125rem] text-muted-foreground">The app reads only the video, so the concept never takes the sample&apos;s brand or claims.</p>
      <div className="flex flex-wrap items-center gap-2.5">
        <Button type="button" disabled={busy} onClick={onRead}>Read this video</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onAnother}>Use another video</Button>
        <span className="text-[0.8125rem] text-muted-foreground">Reading takes up to a minute.</span>
      </div>
    </div>
  );
}
