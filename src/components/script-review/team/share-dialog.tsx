// src/components/script-review/team/share-dialog.tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { GatedButton } from "@/components/permissions/gated-button";
import { useMoveScriptStage, useShareScript } from "@/hooks/queries/script-review";
import { errorMessage } from "@/lib/avatars/utils";
import type { TeamScriptReview } from "@/lib/script-review/assemble";
import { TEAM_STAGE_MOVES } from "@/lib/script-review/constants";
import { scriptSharePathFor } from "@/lib/script-review/paths";
import type { Script } from "@/lib/scripts/schema";
import { ShareResultDialog, useShowShareResult, type ShareResult } from "./share-result";

/** Spec 4 §3 steps 2–4: share the script, its avatars and storyboard as the next version (one way to
 *  share, D386), get the link.
 *  At Visualise it is the Move to In review button: moving into In review also shares (D349, refined),
 *  so the client's link never shows a version older than the one the team sent for review. The move
 *  can unmount this button (the copilot's send card is gone In review), so the result is shown by the
 *  nearest ShareResultProvider when there is one, and only here when there is not. */
export function ShareDialog({ clientId, script, latest, moving = false, offReason = null }: {
  clientId: string;
  script: Script;
  latest: TeamScriptReview["latest"];
  moving?: boolean;
  /** Set when the person may not share (or move): the button shows disabled with this reason (D602). */
  offReason?: string | null;
}) {
  const router = useRouter();
  const share = useShareScript(clientId, script.id);
  const move = useMoveScriptStage(clientId, script.id);
  const [open, setOpen] = useState(false);
  const showResult = useShowShareResult();
  const [done, setDone] = useState<ShareResult | null>(null);
  const next = (latest?.number ?? 0) + 1;
  const pending = share.isPending || move.isPending;

  async function submit() {
    try {
      const out = moving ? await move.mutateAsync({ move: "to_review" }) : await share.mutateAsync();
      setOpen(false);
      if (out.version && out.shareToken) {
        const result = { number: out.version.number, path: scriptSharePathFor(out.shareToken, script.doc.header.title) };
        if (showResult) showResult(result);
        else setDone(result);
      }
    } catch (e) {
      toast.error(errorMessage(e, moving ? "Could not move the script." : "Could not share the script."));
    } finally {
      // The stage decides what the board shows; a move that went through without its share still moved.
      if (moving) router.refresh();
    }
  }

  const label = moving ? TEAM_STAGE_MOVES.to_review.label : latest ? "Share again" : "Share";
  if (offReason) {
    return (
      <GatedButton allowed={false} offReason={offReason} size="sm">
        <Send strokeWidth={1.5} />
        {label}
      </GatedButton>
    );
  }

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger render={<Button size="sm" />}>
          <Send strokeWidth={1.5} />
          {label}
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{moving ? `Send version ${next} to the client` : `Share version ${next}`}</DialogTitle>
            <DialogDescription>
              {moving
                ? "Moving into In review shares the script, the avatars and the storyboard as they are now. The client sees this version, frozen, until you share again."
                : "Shares the script, the avatars and the storyboard as they are now. The client sees this version, frozen, until you share again; edits after this stay with the team until the next share."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={submit} disabled={pending}>
              {pending ? (moving ? "Moving and sharing…" : "Sharing…") : moving ? "Move and share" : `Share version ${next}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {!showResult && <ShareResultDialog result={done} open={done !== null} onClose={() => setDone(null)} />}
    </>
  );
}
