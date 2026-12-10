// D623 — what the multishot writer is told about a reel of a known type, on top of its own rules.
// Written from what operators changed when making real reels of that type: each line is something
// they kept adding by hand. Generic: no brand, product or person is named here. The lead's manner
// comes from the script (cast manner), never from this file.
import type { ScriptType } from "@/lib/scripts/script-types";

export const REEL_TYPE_LAYERS: Record<ScriptType, string> = {
  "founder-led": `A real person from the brand speaks to camera; product shots and b-roll are shots of their own.
- Every shot is photoreal live-action footage of a real person and real things: never animated, drawn or stylised.
- A shot where the lead speaks shows the lead speaking and nothing else: no cutaway, montage or scene change inside it.
- Frame a speaking shot medium or waist-up, the camera static and locked off, the lead looking into the lens, unless the shot text says otherwise.
- Speaking shots that follow each other are one continuous take: the same place, position, posture and light, and no transition between them.
- What the shot text has the lead show (the pack, a phone, a count on their fingers) is in their hands, facing the camera.`,
};
