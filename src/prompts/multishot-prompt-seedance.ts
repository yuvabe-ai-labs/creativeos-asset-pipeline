// D236/D238 — Seedance 2.5's multishot writer.
//
// Its own system prompt rather than Omni's or Kling's with a swapped block: Seedance publishes its
// own prompt formula and its own sound-tagging convention, and forcing them into either sibling's
// shape would fight the vendor's own guidance. What is shared is imported from
// multishot-prompt-generate.ts, the canonical file; what differs is here.
//
// The RETURN SHAPE IS IDENTICAL. This writer returns the same plan JSON — {references, beats[{cutId,
// text}]} — and never formats a shot itself. `renderPlan` turns beats into Seedance's `0-2s:` lines
// (the "bare-timecode" shotFormat, D244), so the writer is never told the wire format and cannot
// drift from it. That is D238's consequence and it is the single most important thing about this
// file: no timecodes, no shot numbers, and no `0-2s:`-style examples belong anywhere below.
import {
  MULTISHOT_PLAN_SCHEMA,
  multishotCore,
  type MultishotPromptSpec,
} from "./multishot-prompt-generate";
import { MULTISHOT_AUTHORING_MODEL } from "./video-prompt-generate";

// @2 (D262): shares the transcribe-or-empty look rule and the no-assumed-setting contract.
// @3 (D263): shares the trimmed, simple-motion craft block.
// @4: the voiceover is written into the beats, verbatim (shared VOICEOVER rule).
// @5: `cutId` is enum-constrained to the node's own ids (planSchemaForCuts). System text unchanged;
//     bumped because the shared SCHEMA changed.
// @6 (D267, Task 5): the writer no longer writes dialogue or the voiceover; renderPlan appends it.
// @7 (D319): shares the role-aware reference reading and the `references` scratch field.
// @8 (D441–D445): shares the named-not-described product rule, the operator's rules in place of the
//     look, and the reading's role enum and name; no subtitles (no on-screen text, D445).
// @9 (D453): shares the storyboard-moment and worn-product rules and the reading's frames.
// @10 (D455): shares the rule that the operator's direction comes first and is written into beats.
// @11 (D457): shares the graphics-after-generation, action-first and place-not-props rules.
// @12 (D458): shares the props-keep-their-names and shot-by-shot steady camera rules.
// @13 (D491): shares the named-not-described rule for a referenced person.
// @14 (D615): built on the shared core (`multishotCore`); its own rules are only the part order
//     within a beat and sound, written only when the shot asks for it (it had been adding sound
//     to shots that asked for none). The part order moves the shot's sentences whole, never
//     splitting or repeating one (gpt-6-luna listed the subject up front and then wrote it again).
// @15 (D619): MENTIONS and the best-fit rule via the shared core.
// @16 (D620): mention roles (thing, moment, shot) via the shared core.
// @17 (D621): who a shot follows, via the shared core.
// @18 (D622): connected pictures used where they fit, via the shared core.
// @19 (D623): reel type rules and manners, via the shared core.
// @20 (D625): a shot's own storyboard sketch is its "shot" picture, via the shared core.
// @21 (D633): storyboard panels cited again, graphics as motion graphics, "back to camera", via the shared core.
// @22 (D634): hands, food and props, via the shared core.
// @23 (D636): the food eval's fixes, via the shared core.
// @24 (D637): the shot picture is the starting state, via the shared core.
// @25 (D652): no camera in a beat whose camera the operator chose, via the shared core.
// @26 (D686): lines placed by id in each beat's speech (LINES), via the shared core.
// @27 (D691): a line's "to" is the one the script gives it, via the shared core.
export const MULTISHOT_SEEDANCE_PROMPT_ID = "multishot-prompt-seedance@30";

/** Seedance's own rules: no per-beat limit, the order it reads a beat in, and its sound marks. */
const SEEDANCE_RULES = `LENGTH
There is no length limit for a beat. Write to the length its shot needs.

ORDER WITHIN A BEAT
Seedance reads a beat best in this order: subject, action, scene, visual style, camera, sound. Lead
with the subject and its action where the shot text allows it. Move the shot text's sentences whole:
never split, repeat or list a part twice to fit this order. The actions and camera moves stay in the
shot's own order. Omit a part the beat does not need.

SOUND
Seedance makes sound together with the picture. Write sound only when the shot text asks for it,
closing the beat, marked () for music and <> for sound effects. Never add sound the shot does not
ask for, and never write dialogue or the voiceover.`;

const SYSTEM = `You write the shot-by-shot motion plan for a single multi-shot video generation on Seedance 2.5. The whole sequence runs up to 30 seconds.

${multishotCore(SEEDANCE_RULES, "triple")}`;

export function multishotPromptSeedance(): MultishotPromptSpec {
  return {
    id: MULTISHOT_SEEDANCE_PROMPT_ID,
    model: MULTISHOT_AUTHORING_MODEL,
    system: SYSTEM,
    // The SAME schema every writer answers against — the plan JSON does not vary by model, only the
    // system prompt and the renderer do (D238). Imported, never copied: two copies of this shape is
    // exactly the drift the reuse rule in AGENTS.md exists to prevent.
    schema: MULTISHOT_PLAN_SCHEMA,
  };
}
