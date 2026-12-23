// D639 — the multishot writers for the fal models (D635): Kling 4.0, HappyWan (and Prime) and
// H3 Max. Like every writer, each is the shared core (`multishotCore`, D615) plus that model's own
// rules, and returns the same plan JSON; the renderer lays the beats out in the model's own shot
// format (multishot-plan.ts), so no writer is told the wire format. The rules come from each
// vendor's guidance, as the single-shot writers (D638):
//   - Kling 4.0: Kling's Kling 4.0 user guide (a job per reference, positive and concrete wording)
//     and fal's 512-character limit per shot;
//   - HappyWan: Alibaba's official guide for its reference-to-video Wan models ("Shot content:
//     Describe the specific behavior of the main character or object in each shot"; images named
//     in place). Alibaba publishes no HappyWan guide;
//   - H3 Max: MiniMax's H3 prompt-writing guides ("For ordinary cuts, use `the camera cuts to`";
//     "A cut should introduce new information about the subject, space, state, viewpoint, or
//     time"; camera "with small amplitude at slow speed"), and its 7,000-character prompt limit.
// One file for the three, apart from the older writers, which change often.
import {
  MULTISHOT_PLAN_SCHEMA,
  multishotCore,
  type MultishotPromptSpec,
} from "./multishot-prompt-generate";
import { MULTISHOT_AUTHORING_MODEL } from "./video-prompt-generate";

// @2 (D652): no camera in a beat whose camera the operator chose, via the shared core (and H3's
//     own CAMERA rule says so too).
// @3 (D686): lines placed by id in each beat's speech (LINES), via the shared core.
// @4 (D691): a line's "to" is the one the script gives it, via the shared core.
export const MULTISHOT_KLING_4_PROMPT_ID = "multishot-prompt-kling-4@5";
export const MULTISHOT_HAPPY_WAN_PROMPT_ID = "multishot-prompt-happy-wan@5";
export const MULTISHOT_H3_PROMPT_ID = "multishot-prompt-h3@5";

const SAY_IT_POSITIVELY = `SAY IT POSITIVELY
Write what should be seen, not what should not: "she is shown in profile while on the phone", not
"don't show her face". Write the look as concrete light, surfaces and colour, never as words about
quality ("premium", "cinematic").`;

const KLING_4_RULES = `LENGTH
Keep each beat under 512 characters: Kling 4.0 rejects a longer shot. Aim for about 400, so the
operator has room to add a reference handle. When a shot's own words do not fit, keep its specifics
(KEEP THE SHOT'S OWN WORDS) before anything you added, and say in your notes which shot was cut.

ONE JOB PER REFERENCE
Kling 4.0 follows references best when each has one job. Where two pictures could both supply the
same thing (a face, an outfit, a background), say in the beat which one does.

${SAY_IT_POSITIVELY}`;

const HAPPY_WAN_RULES = `LENGTH
There is no length limit for a beat. Write to the length its shot needs.

EACH BEAT
HappyWan has no first frame: it builds every shot from the references and your words. Each beat says
what the main person or object does in that shot, names the pictures in place ("the woman in
@Image 1 lifts the jar from @Image 2"), and says where it happens when the shot moves somewhere new.
One action per beat; the shots are the cuts. A beat with lines said on camera: the exchange is the
action. Say where each person stands and give each at most one small action; nobody leaves their
place or turns to the camera unless the shot says so.

SOUND
Never write dialogue, the voiceover, music or sound: the sound rules are added to the request.`;

const H3_RULES = `LENGTH
The whole prompt must stay under 7,000 characters, the shared rules and the voiceover included.
Write each beat as fully as its shot needs, and keep it in proportion to its length.

CUTS
Begin every beat after the first with "the camera cuts to", then what the new shot shows. Each cut
brings something new: a different subject, place, state, viewpoint or moment. Keep every person and
product the same across the cuts.

CAMERA
Within a shot, one move, in this form: "the camera pushes in with small amplitude at slow speed".
Moves: push in, pull out, pan left or right, truck left or right, tilt up or down, pedestal up or
down, arc shot, tracking shot, static shot. No dissolves or morphs between shots. A shot whose camera
the operator chose gets no move from you: it is added to that beat for you.

SOUND
Never write dialogue, the voiceover or music: the sound rules are added to the request.`;

function writer(id: string, modelLine: string, rules: string): MultishotPromptSpec {
  return {
    id,
    model: MULTISHOT_AUTHORING_MODEL,
    system: `You write the shot-by-shot motion plan for a single multi-shot video generation on ${modelLine}

${multishotCore(rules, "triple")}`,
    // The same schema every writer answers against (D238): only the system prompt and the
    // renderer vary by model.
    schema: MULTISHOT_PLAN_SCHEMA,
  };
}

export function multishotPromptKling4(): MultishotPromptSpec {
  return writer(MULTISHOT_KLING_4_PROMPT_ID, "Kling 4.0. The whole sequence runs up to 30 seconds.", KLING_4_RULES);
}

export function multishotPromptHappyWan(): MultishotPromptSpec {
  return writer(MULTISHOT_HAPPY_WAN_PROMPT_ID, "HappyWan. The whole sequence runs up to 45 seconds.", HAPPY_WAN_RULES);
}

export function multishotPromptH3(): MultishotPromptSpec {
  return writer(MULTISHOT_H3_PROMPT_ID, "MiniMax H3. The whole sequence runs up to 15 seconds.", H3_RULES);
}
