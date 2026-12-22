"use client";

import { useState } from "react";
import { toast } from "sonner";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { GatedButton } from "@/components/permissions/gated-button";
import { useCan } from "@/components/permissions/use-can";
import { useDrawReel, useRemoveReel, useSaveShotText } from "@/hooks/queries/reels";
import { creditRefusalMessage } from "@/lib/billing/refusal-copy";
import { isReelLive } from "@/lib/reels/rules";
import type { Reel, ShotTextKey } from "@/lib/reels/schema";
import { ApiError } from "@/services/read-json";
import { ReelBoardHeader } from "./reel-board-header";
import { ShotRow } from "./shot-row";
import { ShotSketch } from "./shot-sketch";

/** A refused draw, as a person reads it: the credit wording for a refusal over credits, the
 *  server's own sentence otherwise (a board still being drawn, a price not set). */
function refusal(e: Error): string {
  return e instanceof ApiError && e.status === 402 ? creditRefusalMessage(e.message) : e.message;
}

/** One reel's rough board (board 3a): its header, then every shot with its sketch and words, or
 *  only the row of sketches when the details are hidden. */
export function ReelBoard({ reel, number, clientId, batchId, perSketch }: {
  reel: Reel;
  /** Its place on the page, from 1. */
  number: number;
  clientId: string;
  batchId: string;
  perSketch: number | null;
}) {
  const [open, setOpen] = useState(true);
  // The words the last note rewrote, by shot: marked on the board until that shot is redrawn again.
  const [changed, setChanged] = useState<Record<string, ShotTextKey[]>>({});
  const [redraws, setRedraws] = useState<Record<string, number>>({});
  const save = useSaveShotText(clientId, batchId);
  const draw = useDrawReel(clientId, batchId);
  const remove = useRemoveReel(clientId, batchId);
  const mayGenerate = useCan("generate", clientId);
  const mayRemove = useCan("delete", clientId);

  const busy = isReelLive(reel) || draw.isPending;
  // While the script is being written, or is about to be, a changed word would be written over.
  const locked = reel.status === "writing" || (isReelLive(reel) && reel.shots.some((s) => s.text.seconds === 0));
  const missing = reel.shots.filter((s) => s.sketch.status !== "ready").length;
  const cost = (shots: number) => (perSketch === null ? null : perSketch * shots);
  const start = (body: { shotId?: string; only?: "missing"; note?: string }) =>
    draw.mutate({ reelId: reel.id, ...body }, {
      onSuccess: (res) => {
        const { shotId } = body;
        if (!shotId) return setChanged({});
        setChanged((c) => ({ ...c, [shotId]: res.changed }));
        setRedraws((n) => ({ ...n, [shotId]: (n[shotId] ?? 0) + 1 }));
      },
      onError: (e) => toast.error(refusal(e)),
    });
  /** The shot whose note is being worked into its words right now. */
  const changing = draw.isPending && draw.variables?.note ? draw.variables.shotId : undefined;

  return (
    <section id={`reel-${reel.id}`} className="flex scroll-mt-6 flex-col gap-4 rounded-xl border bg-card p-[1.375rem] shadow-card">
      <ReelBoardHeader
        reel={reel}
        number={number}
        open={open}
        onToggle={() => setOpen((o) => !o)}
        busy={busy}
        boardCost={cost(reel.shots.length)}
        mayGenerate={mayGenerate}
        mayRemove={mayRemove}
        removing={remove.isPending}
        onRedrawBoard={() => start({})}
        onRemove={() => remove.mutate(reel.id, { onSuccess: () => toast.success("Reel removed"), onError: (e) => toast.error(e.message) })}
      />

      {reel.status === "writing" && <p className="text-sm font-medium" aria-live="polite">Writing this reel…</p>}
      {reel.status === "failed" && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm font-medium text-destructive-text">{reel.error ?? "This reel needs a fix."}</p>
          <GatedButton allowed={mayGenerate} variant="outline" size="sm" disabled={busy || missing === 0 || perSketch === null} onClick={() => start({ only: "missing" })}>
            Try again
            {perSketch !== null && <span aria-hidden>·</span>}
            <AvatarCreditCost credits={cost(missing)} />
            {perSketch !== null && "credits"}
          </GatedButton>
        </div>
      )}

      {open ? (
        <ol className="flex flex-col divide-y border-t">
          {reel.shots.map((shot) => (
            <ShotRow
              key={shot.id}
              shot={shot}
              reel={reel}
              busy={busy}
              locked={locked}
              perSketch={perSketch}
              mayGenerate={mayGenerate}
              onSave={(key, value) => save.mutate({ reelId: reel.id, shotId: shot.id, key, value }, { onError: (e) => toast.error(e.message) })}
              changed={changed[shot.id]}
              changing={changing === shot.id}
              redraws={redraws[shot.id]}
              onRedraw={(note) => start({ shotId: shot.id, ...(note ? { note } : {}) })}
            />
          ))}
        </ol>
      ) : (
        <ol className="flex gap-3 overflow-x-auto border-t pt-4">
          {reel.shots.map((shot) => (
            <li key={shot.id}><ShotSketch shot={shot} number={shot.position + 1} busy={busy} perSketch={perSketch} mayGenerate={mayGenerate} /></li>
          ))}
        </ol>
      )}
    </section>
  );
}
