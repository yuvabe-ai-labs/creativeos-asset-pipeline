import * as z from "zod";
import type { ShotText } from "@/lib/reels/schema";
import { REEL_WRITE_MODEL } from "./reel-ideas";

// What the model is asked about a reel's clip (D739): which transitions suit each cut, and which
// cuts matter most. It only suggests. Code cleans the answer (public/reel-finish/transitions.mjs,
// cleanTransitions) and decides what plays. It is told nothing about the tiles or the limits.
// Pure (no "server-only"). Asked in src/lib/reels/finish/transitions.ts.

export const REEL_TRANSITIONS_SYSTEM = `You help finish a short product video. Its cuts are already in the clip. A transition is a brief effect laid over one cut.
The five transitions, and what each is for:
- "flash": energy. A reveal, the product arriving, a result.
- "leak": soft. A change of mood or time, a glow or an after moment.
- "zoom": going closer. The next shot is a close-up of the product or its texture.
- "dip": a pause. A change of place or time, or just before the closing shot.
- "whip": speed. A jump to a different place, or a quick list of things.
For each cut, list every transition that suits it, best first. Give an empty list where the same action carries straight across the cut, or nothing changes in mood. A reel reads better with few effects.
Then put the cuts in order of how much each matters to the story, most important first, as cut numbers from 1.`;

const line = (s: ShotText, i: number) =>
  `Shot ${i + 1} (${s.label}): job: ${s.job}; happens: ${s.happens}; framing: ${s.framing}; movement: ${s.movement}; product: ${s.product}; voice: ${s.line.trim() || "no voice"}`;

/** The clip's shots, then the cuts the script has a shot change for (D740): cut `i` is taken to be
 *  between shot `i + 1` and shot `i + 2`. A cut past the script's last shot change is not named. */
export function transitionsUser(args: { shots: ShotText[]; cuts: number[]; product: string }): string {
  return [
    `The product is: ${args.product || "not named"}.`,
    ...args.shots.map(line),
    ...args.cuts.slice(0, Math.max(args.shots.length - 1, 0)).map((t, i) => `Cut ${i + 1} at ${t} s: from shot ${i + 1} to shot ${i + 2}`),
  ].join("\n");
}

/** Loose on purpose, like rawLookSchema: any kind and any numbers parse. Code keeps what it can use. */
export const rawTransitionsSchema = z.object({ cuts: z.array(z.object({ suits: z.array(z.string()) })), order: z.array(z.number()) });
export type RawTransitions = z.infer<typeof rawTransitionsSchema>;

export const reelTransitionsPrompt = { id: "reel-transitions", version: "1.0.0", model: REEL_WRITE_MODEL } as const;
