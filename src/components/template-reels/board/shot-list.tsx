"use client";

import { Fragment } from "react";
import type { Reel, ShotTextKey } from "@/lib/reels/schema";
import { AddShot } from "./add-shot";
import { ShotRow } from "./shot-row";
import { ShotSketch } from "./shot-sketch";
import { ShotTools } from "./shot-tools";
import type { ShotEdits } from "./use-shot-edits";

/** A board's shots. Shown in full, each shot with its words and an add chip before, between and
 *  after; hidden, only the row of sketches with one add chip at the end. */
export function ShotList({ reel, open, edits, busy, locked, perSketch, mayGenerate, changed, changing, redraws, onSave, onRedraw }: {
  reel: Reel;
  open: boolean;
  edits: ShotEdits;
  busy: boolean;
  locked: boolean;
  perSketch: number | null;
  mayGenerate: boolean;
  /** The words the last note rewrote, by shot. */
  changed: Record<string, ShotTextKey[]>;
  /** The shot whose note is being worked into its words. */
  changing: string | undefined;
  redraws: Record<string, number>;
  onSave: (shotId: string, key: ShotTextKey, value: string | number) => void;
  onRedraw: (shotId: string, note: string) => void;
}) {
  const off = !edits.can || busy;
  const chip = (at: number, across = false) => (
    <AddShot at={at} perSketch={perSketch} mayGenerate={mayGenerate} disabled={off} adding={edits.adding} across={across} onAdd={edits.add} />
  );
  const tools = (shotId: string, i: number, across: boolean) => (
    <ShotTools
      number={i + 1} first={i === 0} last={i === reel.shots.length - 1} onlyShot={reel.shots.length === 1} disabled={off} removeDisabled={!edits.canRemove || busy} across={across}
      onMove={(delta) => edits.move(shotId, delta)} onRemove={() => edits.remove(shotId)}
    />
  );

  if (!open) {
    return (
      <ol className="flex items-start gap-3 overflow-x-auto border-t pt-4">
        {reel.shots.map((shot, i) => (
          <li key={shot.id} className="flex flex-col items-center gap-2">
            <ShotSketch shot={shot} number={i + 1} busy={busy} perSketch={perSketch} mayGenerate={mayGenerate} />
            {tools(shot.id, i, true)}
          </li>
        ))}
        <li className="flex flex-none items-center self-center">{chip(reel.shots.length, true)}</li>
      </ol>
    );
  }
  return (
    <ol className="flex flex-col border-t">
      <li className="flex justify-center py-2">{chip(0)}</li>
      {reel.shots.map((shot, i) => (
        <Fragment key={shot.id}>
          <ShotRow
            shot={shot}
            number={i + 1}
            tools={tools(shot.id, i, false)}
            reel={reel}
            busy={busy}
            locked={locked}
            perSketch={perSketch}
            mayGenerate={mayGenerate}
            onSave={(key, value) => onSave(shot.id, key, value)}
            changed={changed[shot.id]}
            rewritten={edits.rewritten[shot.id]}
            rewriting={edits.rewriting}
            changing={changing === shot.id}
            redraws={redraws[shot.id]}
            onRedraw={(note) => onRedraw(shot.id, note)}
          />
          <li className="flex justify-center py-2">{chip(i + 1)}</li>
        </Fragment>
      ))}
    </ol>
  );
}
