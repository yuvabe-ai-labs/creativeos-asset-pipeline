// D236/D238 — Kling 3.0 Omni's multishot writer.
//
// Its own system prompt rather than Omni's with a swapped block (operator's call). What is shared
// is imported from multishot-prompt-generate.ts, the canonical file; what differs is here.
//
// The RETURN SHAPE IS IDENTICAL. This writer returns the same plan JSON — {references, beats[{cutId,
// text}]} — and never formats a shot itself. `renderPlan` turns beats into `shot n, m, words;`
// triples, so the writer is never told the wire format and cannot drift from it. That is D238's
// consequence and it is the single most important thing about this file.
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
// @6 (D267, Task 5): the writer no longer writes the spoken words; renderPlan appends the line.
// @7 (D281): shares the identity-only reference rule and the numbered-reference direction.
// @8 (D319): shares the role-aware reference reading and the `references` scratch field.
// @9 (D441–D444): shares the named-not-described product rule, the operator's rules in place of the
//     look, and the reading's role enum and name.
// @10 (D453): shares the storyboard-moment and worn-product rules and the reading's frames.
// @11 (D455): shares the rule that the operator's direction comes first and is written into beats.
// @12 (D457): shares the graphics-after-generation, action-first and place-not-props rules.
// @13 (D458): shares the props-keep-their-names and shot-by-shot steady camera rules.
// @14 (D491): shares the named-not-described rule for a referenced person.
// @15 (D615): built on the shared core (`multishotCore`); its own rules are only the 512-character
//     limit (the shot's own words cut last, and a cut reported in the notes) and telling things apart.
// @16 (D619): MENTIONS and the best-fit rule via the shared core.
// @17 (D620): mention roles (thing, moment, shot) via the shared core.
// @18 (D621): who a shot follows, via the shared core.
// @19 (D622): connected pictures used where they fit, via the shared core.
// @20 (D623): reel type rules and manners, via the shared core.
// @21 (D625): a shot's own storyboard sketch is its "shot" picture, via the shared core.
// @22 (D633): storyboard panels cited again, graphics as motion graphics, "back to camera", via the shared core.
// @23 (D634): hands, food and props, via the shared core.
// @24 (D636): the food eval's fixes, via the shared core.
// @25 (D637): the shot picture is the starting state, via the shared core.
// @26 (D652): no camera in a beat whose camera the operator chose, via the shared core.
// @27 (D686): lines placed by id in each beat's speech (LINES), via the shared core.
// @28 (D686): a beat that holds lines stays short, since code adds the speech inside the same 512.
// @29 (D691): a line's "to" is the one the script gives it, via the shared core.
export const MULTISHOT_KLING_PROMPT_ID = "multishot-prompt-kling@30";

/** Kling's own rules: its hard per-shot limit, and the merging it does with look-alike subjects. */
const KLING_RULES = `LENGTH
Keep each beat under 512 characters: Kling rejects a longer one. Aim for about 400, so the operator
has room to add a reference handle. When a shot's own words do not fit, keep its specifics (KEEP THE
SHOT'S OWN WORDS) before anything you added, and say in your notes which shot was cut.
A beat that holds lines shares those 512 characters with its speech, which code adds after the beat:
about 200 characters for each line on camera, plus the line's own words. Keep such a beat to one
short sentence of action (about 100 characters), and spread the lines over the shots where the
script allows it, rather than three or more in one shot.

TELLING THINGS APART
Kling merges two things it cannot tell apart:
- Two un-referenced people with the same description become one person, or a blend. Tell them
  apart by where they are or what they hold.
- Two similar products in one shot need a separator: "the tan pair on the left of frame, the black
  pair on the right".
- A referenced subject must be large enough to read, never a detail in the far background.
- Do not let one name be contained in another, or reuse a name as an ordinary word in the beat.`;

const SYSTEM = `You write the shot-by-shot motion plan for a single multi-shot video generation on Kling 3.0 Omni.

${multishotCore(KLING_RULES, "triple")}`;

export function multishotPromptKling(): MultishotPromptSpec {
  return {
    id: MULTISHOT_KLING_PROMPT_ID,
    model: MULTISHOT_AUTHORING_MODEL,
    system: SYSTEM,
    // The SAME schema Omni's writer answers against — the plan JSON does not vary by model, only
    // the system prompt and the renderer do (D238). Imported, never copied: the merge path
    // (`mergeRefinedPlan`) depends on this shape, and two copies of it is exactly the drift the
    // reuse rule in AGENTS.md exists to prevent.
    schema: MULTISHOT_PLAN_SCHEMA,
  };
}
