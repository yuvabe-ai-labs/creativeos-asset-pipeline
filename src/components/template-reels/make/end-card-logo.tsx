"use client";

import { useRef } from "react";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LOGO_ACCEPT } from "@/lib/clients/constants";
import type { CaptionView } from "./use-clip-view";
import type { EndCardState } from "./use-end-card";

const quiet = "text-[0.8125rem] text-muted-foreground";
const spinner = <Loader2 className="animate-spin" strokeWidth={1.5} aria-hidden />;

/** What a brand with no logo means for this reel's end card (D740): the card with the two ways on
 *  while it waits, the brand's name after a skip with the way to a logo, and, for this visit, that a
 *  logo added here was used, once the reel finished with it is there. Each press is the whole action. Nothing for a brand with a logo. */
export function EndCardLogo({ logo, mark, brand, end, disabled }: {
  logo: CaptionView["logo"];
  /** What the finished end card was made with. */
  mark: CaptionView["endMark"];
  brand: string;
  end: EndCardState;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { running, error } = end;
  // A press keeps its own button on screen until it is over, though what it saved already shows.
  const at = running === "replace" ? "name" : running ? "waiting" : logo;
  const said = error && <p role="alert" className="text-sm font-medium text-destructive-text">{error}</p>;
  if (at === "has") return said || (end.added && mark === "logo" ? <p role="status" className={quiet}>{`Logo saved to ${brand}. This reel was finished again with it.`}</p> : null);

  const waits = at === "waiting";
  const choose = () => input.current?.click();
  const picker = (
    <Input
      ref={input} type="file" accept={LOGO_ACCEPT} className="hidden" aria-hidden tabIndex={-1} disabled={disabled}
      onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void (waits ? end.addLogo(file) : end.replaceName(file)); }}
    />
  );
  if (!waits) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p className={quiet}>{`${brand} has no logo, so this end card shows the brand's name.`}</p>
        <Button
          variant="ghost" size="sm" disabled={disabled} onClick={choose}
          className="border border-dashed border-primary/40 text-primary hover:bg-primary/5 hover:text-primary"
        >
          {running === "replace" && spinner}
          Add logo and finish again
        </Button>
        {picker}
        {said}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/50 p-3.5">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold text-foreground">{`${brand} has no logo yet`}</p>
        <p className={quiet}>This reel is finished with its captions and transitions. Its end card is waiting for the logo.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={disabled} onClick={choose}>
          {running === "add" ? spinner : <Upload strokeWidth={1.5} aria-hidden />}
          Add logo
        </Button>
        <Button variant="outline" disabled={disabled} onClick={() => void end.skip()}>
          {running === "skip" && spinner}
          {"Skip, use the brand's name"}
        </Button>
      </div>
      {picker}
      {said}
      <p className={quiet}>{`The logo is saved to ${brand}, so its later reels don't wait. Either way this reel is finished again by itself.`}</p>
    </div>
  );
}
