// Video-prompt-generate — versioned, evaluable records (mirrors prompt-generate.ts).
// Shared i2v spine + minimal per-provider deltas. Camera is written INTO the text for BOTH
// providers (uniform text-camera, D79): Veo's guide and Kling's guide both put camera language in
// the prompt, and Kling 3.0 has no camera_control param (capability map). The spine is also
// preservation-first (D80): it drops the hard word cap and restates the fixed subject identity so
// branded products hold their label/logo/shape, with camera clauses that name their invariants.
// Camera clauses are additionally SUBJECT-SILENT: they state only what the camera does, never an
// effect on the subject. A generated crane clause ("...lifts gently upward so the jar feels more
// elevated") made Kling literally levitate the product off its plinth — an i2v model executes
// subject-state language as subject motion, and a crane/boom is the one move that reads equally as
// camera-rise or subject-rise. Preservation therefore also names ground contact explicitly; the
// negative prompt already carried "floating objects" and lost to the positive clause.
// Refs: https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/video/video-gen-prompt-guide
//       https://cloud.google.com/blog/products/ai-machine-learning/ultimate-prompting-guide-for-veo-3-1
//       https://kling.ai/blog/kling-ai-prompt-guide

/**
 * The subject-silent camera guard. Exists because of a real shipped bug: a generated crane clause
 * ("...lifts gently upward so the jar feels more elevated") made Kling literally levitate the
 * product off its plinth — an i2v model executes subject-state language as subject motion, and a
 * crane/boom is the one move that reads equally as camera-rise or subject-rise. The ground-contact
 * clause is bundled in for the same reason: it is the positive-side fix for the same failure mode
 * (the negative prompt already carried "floating objects" and lost to the positive clause).
 *
 * Shared by three consumers: the Veo spine, the Kling variant (both via `SPINE` below), and the
 * multishot beat writer (src/prompts/multishot-prompt-generate.ts), which asks the model to write
 * camera movement per beat and is exposed to the identical failure mode. Do not inline a copy —
 * import this.
 */
export const SUBJECT_SILENT_CAMERA = `Describe ONLY what the camera does — never what the subject
appears to become. Do not append a purpose clause about the subject's state ("so the jar feels more
elevated"; "making the bottle seem taller"): the video model executes that as subject motion rather
than as a framing effect. This matters most for a crane or boom, which is the one move that reads
equally as "the camera rose" or "the subject rose" — say the camera rises, and never attribute the
rise to the subject. The subject stays in physical contact with the surface it rests on and
does not rise, float, or lift off it.`;

/**
 * D441 — preservation that points at the picture instead of describing the product. Asking the
 * writer to "restate the product's shape, its label text, logo, lettering, colours" put an
 * inventory of the pack in front of the video model, which then drew the words rather than the
 * reference ("the yellow pouch" came back the wrong yellow, the label as mush). Shared by the spine
 * and Seedance's record, which has its own composition but the same preservation rule.
 */
export const REFERENCE_PRESERVATION = `the frame and any reference carry what things look like.
   Name the product and pin it in a few words ("the jar exactly as in its reference"); never
   describe its colour, shape, label text, lettering or logo, which competes with the picture.
   Keep props where they are and the light as it is: no deformation, no added objects, no changed
   quantities.`;

// Provider-neutral core — no vendor name here; each variant names its own model in the header.
export const SPINE = `A still image (the first frame) is provided. Describe how that frame should come to
life over roughly 8 seconds.

OUTPUT FORMAT
One prose paragraph — no headers, no bullet points, no preamble, no explanation. Be as detailed as
the shot needs to fully specify the motion and preserve the subject — prefer completeness over
brevity, but do not pad with filler. Lead with the camera movement, then the action, then the
preservation note.

STRUCTURE (image-to-video)
1. Camera movement — a single, explicit camera move written as its own clause, with its invariants
   named ("a slow push-in at a constant focal length"; "a locked-off static frame"; "a small-angle
   orbit at constant distance, height, and focal length"). Lead with it, separated from the subject
   action. State the move precisely; where a magnitude is implied, prefer a small, specific one
   (e.g. a 10-15 degree orbit). ${SUBJECT_SILENT_CAMERA}
2. Action — what physically moves (secondary motion: steam drifts, fabric sways, light shifts,
   liquid pours). Keep it grounded in what is already visible in the frame. Describe ONE focused
   moment — do not chain several distinct events ("A, then B, then C") in a single short clip.
3. Preservation — ${REFERENCE_PRESERVATION}

Do not invent new objects, people, settings, or styles that are not in the frame, and do not pad
with generic scene description.

MULTI-IMAGE REFERENCES
When the instruction references "the first image", "the second image" etc., each refers to a
distinct visual input. Describe camera movement and secondary motion that serves the composition of
all referenced frames — do not re-describe their visual content.

If motion controls are provided, honor them exactly.`;

/**
 * The hype words banned from every motion prompt. Shared verbatim by the Veo record below and the
 * multishot writer (src/prompts/multishot-prompt-generate.ts) — extracted so raising the list is
 * one edit rather than two prompts quietly drifting apart.
 */
export const MOTION_AVOID_LIST =
  '"cinematic masterpiece", "ultra realistic", "8K", "stunning", "beautiful".';

/**
 * Which prompt variant a motion prompt is written for (D243).
 *
 * Renamed from `VideoProvider`, which it never was: two members are providers and one is a model.
 * It is a prompt-variant key, persisted on `VideoPromptNodeData.targetProvider`, and every member
 * now maps to its OWN record — Gemini Omni used to fall through to Veo's.
 */
export const VIDEO_PROMPT_TARGETS = ["veo", "kling", "gemini-omni", "seedance", "kling-4", "happy-wan", "h3"] as const;
/** D638 — "kling-4" (Kling 4.0), "happy-wan" (HappyWan and HappyWan Prime) and "h3" (H3 Max) each have their own writer. */
export type VideoPromptTarget = (typeof VIDEO_PROMPT_TARGETS)[number];

/** A stored or posted value narrowed to a target; anything unknown is Veo, as before. */
export function asVideoPromptTarget(value: unknown): VideoPromptTarget {
  return (VIDEO_PROMPT_TARGETS as readonly unknown[]).includes(value) ? (value as VideoPromptTarget) : "veo";
}

/** @deprecated Use VideoPromptTarget. Kept so the rename is not a breaking change everywhere. */
export type VideoProvider = VideoPromptTarget;

/** Omni cuts by DEFAULT — a continuous take is the thing that has to be asked for. */
export const SINGLE_TAKE_LINE = "In a single unbroken scene. No scene cuts.";

/**
 * The model every multishot plan writer runs on (Omni, Kling and Seedance: see
 * src/prompts/multishot-prompt-*.ts).
 *
 * Kept apart from the single-shot prompts' model (D615). On 10 production Toyota plans run against
 * the D615 prompt (3 Dec 2026), gpt-6-luna kept the shot text as well as gpt-5.4-mini, wrote far
 * more useful notes (it caught missing references), never wrote reference tokens, and cost about a
 * sixth as much; it is slower (median 21 s against 13 s). gpt-6.1-terra wrote the best plans at
 * about 1.4× the mini's price and 29 s; it is the step up if plan quality needs it.
 */
export const MULTISHOT_AUTHORING_MODEL = "gpt-6-luna";

/**
 * D267 (Task 5) — shared by every writer, single-take and multishot. The script's voiceover words
 * are rendered into the prompt verbatim by src/lib/nodes/voiceover.ts (`renderVoiceover`), called
 * from `renderPlan` (src/lib/nodes/multishot-plan.ts); a writer that also wrote them would
 * duplicate or paraphrase client copy in a paid clip — which is exactly what shipped before this:
 * asked to place every line from a whole reel into one node's beats, the writer kept one and
 * dropped the rest, trading a shot's own action away to fit a line that didn't belong there. What a
 * writer never places, it cannot misplace. What a writer CAN still do is make the visuals support
 * the line it is told is coming.
 */
export const VO_PERFORMANCE_RULES = `VOICEOVER
When a shot lists voiceover lines, those exact words are added to the prompt after you write it. NEVER write, quote or paraphrase them, and never describe a voice.
- A line spoken by someone ON SCREEN: keep that person's face visible and readable toward the camera while they speak; give them one simple action; nothing covers the mouth; no fast head turns.
- A NARRATOR line: nobody on screen speaks, moves their lips as if talking, or addresses the camera.
- A shot with no voiceover lines: do not describe anyone speaking.`;

export type VideoProviderPrompt = {
  id: string;
  version: number;
  model: string;
  system: string;
};
