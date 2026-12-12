// D235 — what each multishot model allows. This table replaces OMNI_MAX_SECONDS as the cut
// ladder's ceiling.
//
// One constant could describe one model. Kling 3.0 Omni allows 15s where Omni allows 10, caps
// cuts at 6 where Omni states no limit, and caps a beat at 512 characters where Omni states
// nothing — so the ceiling became a lookup.
//
// `null` means THE VENDOR STATES NO LIMIT, and is deliberately not a large sentinel number: a
// limit we invented and a limit they published must not be indistinguishable at the call site.
//
// Parameterised by this table since D258: `group-shots.ts` derives its pack window from the
// `minTotalSeconds` / `maxTotalSeconds` columns. It used to pack to Omni's 10s as a safe floor,
// on the reasoning that packing runs before a model is chosen — correct until Seedance 2.5's 30s
// window made that safety cost three generations where one would do. Which ceiling a given Script
// node was packed at is pinned per parse as `groupingVersion` (D257), so raising it here does not
// repack canvases that already exist.
import {
  GEMINI_OMNI_11_MODEL_ID, GEMINI_OMNI_12_MODEL_ID, KLING_OMNI_MODEL_ID, SEEDANCE_MODEL_ID,
  KLING_4_MODEL_ID, HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID, H3_MAX_MODEL_ID,
} from "@/lib/ai-models/model-ids";

export type MultishotCapability = {
  /** A video-gen client model id. Video Gen generates the ladder on exactly this model. */
  id: string;
  /** Operator-facing, and the name the restriction sentence uses. */
  label: string;
  minTotalSeconds: number;
  maxTotalSeconds: number;
  minCutSeconds: number;
  /** Hard cap on cuts per generation. `null` = no limit the vendor states. */
  maxCuts: number | null;
  /** Per-beat and whole-prompt character ceilings. `null` = none stated. */
  maxCutChars: number | null;
  maxPromptChars: number | null;
  /**
   * How `renderPlan` lays the beats out (D238, D244).
   *   timecode      — `[0-2s] …` cumulative ladder (Gemini Omni)
   *   triple        — `shot n, m, words;` (Kling's API format, NOT its console syntax)
   *   bare-timecode — `0-2s: …` (Seedance 2.5's own tutorial format)
   *   wan-shot      — `Shot 1 [0–3 s] …` (Alibaba's multi-shot formula, HappyWan; D639)
   *   h3-shot       — `[Shot 1] …`, `[Shot 2] At 00:03.000, …` (MiniMax's H3 guide; D639)
   */
  shotFormat: "timecode" | "triple" | "bare-timecode" | "wan-shot" | "h3-shot";
  /**
   * Which reference-token dialect a beat's citations are stored in (D245).
   *
   * NAMED, not derived from `refTokenBase`. Kling's `@image_1` and Seedance's `@Image 1` are BOTH
   * 1-based, so the numeric base no longer identifies a dialect — and those two shapes differ by
   * one character's case and a space, which is exactly the near-collision that binds a citation to
   * the wrong image silently, in a clip already paid for.
   */
  refTokenDialect: "image-ref" | "kling-image" | "seedance-image";
  /**
   * First index a reference token carries: `<IMAGE_REF_0>` vs `@image_1`.
   *
   * Currently retained for context but has no production reader — `refsCitedIn` hardcodes the
   * offset per dialect branch and does not consult this field. Retained for now because removing
   * it is a wider change across the type, three entries and their tests, and is the final
   * whole-branch review's call.
   */
  refTokenBase: 0 | 1;
  /**
   * D484 — still selectable, so saved nodes keep working, but never picked for a NEW node
   * (`bestFitMultishotModel`) and left out of the help templates. Set on a version being retired.
   */
  retiring?: true;
};

export const MULTISHOT_MODELS: MultishotCapability[] = [
  // Listed first: `bestFitMultishotModel` keeps the first model on a tie, and at 15s Omni 1.2 ties
  // Kling 3.0 Omni while costing less per second ($0.07 against $0.084 at 720p).
  {
    id: GEMINI_OMNI_12_MODEL_ID,
    label: "Gemini Omni 1.2",
    minTotalSeconds: 3,
    maxTotalSeconds: 15,
    minCutSeconds: 1,
    maxCuts: null,
    maxCutChars: null,
    maxPromptChars: null,
    shotFormat: "timecode",
    refTokenDialect: "image-ref",
    refTokenBase: 0,
  },
  {
    id: GEMINI_OMNI_11_MODEL_ID,
    label: "Gemini Omni 1.1",
    retiring: true,
    minTotalSeconds: 3,
    maxTotalSeconds: 10,
    minCutSeconds: 1,
    maxCuts: null,
    maxCutChars: null,
    maxPromptChars: null,
    shotFormat: "timecode",
    refTokenDialect: "image-ref",
    refTokenBase: 0,
  },
  {
    id: KLING_OMNI_MODEL_ID,
    label: "Kling 3.0 Omni",
    minTotalSeconds: 3,
    maxTotalSeconds: 15,
    minCutSeconds: 1,
    // All three are the vendor's own published rejections, not house style.
    maxCuts: 6,
    maxCutChars: 512,
    maxPromptChars: 3072,
    shotFormat: "triple",
    refTokenDialect: "kling-image",
    refTokenBase: 1,
  },
  {
    id: SEEDANCE_MODEL_ID,
    label: "Seedance 2.5",
    // The first capability whose floor is not 3. `checkLadder` already reads
    // `cap.minTotalSeconds`, so nothing needed changing to support it.
    minTotalSeconds: 4,
    maxTotalSeconds: 30,
    minCutSeconds: 1,
    // The vendor states no cut cap and no character ceilings. `null` means exactly that — it is
    // not "unknown, so guess a number".
    maxCuts: null,
    maxCutChars: null,
    maxPromptChars: null,
    shotFormat: "bare-timecode",
    refTokenDialect: "seedance-image",
    refTokenBase: 1,
  },
];

/**
 * D639 — the fal models (D635), offered on the Multishot node's picker and chosen by hand only.
 * Kept OUT of MULTISHOT_MODELS on purpose: that list sets the window a Script packs its clips to
 * (group-shots.ts) and the help templates, and adding a 45 s or 1 s model there would change how
 * every new script is grouped. Every limit is fal's schema; `null` where fal and the vendor state none.
 */
export const HAND_PICKED_MULTISHOT_MODELS: MultishotCapability[] = [
  {
    id: KLING_4_MODEL_ID,
    label: "Kling 4.0",
    // duration 3–30; multi_prompt shots of 1–30 s whose sum is the clip; each shot's prompt
    // "maxLength": 512. No cap on the number of shots is stated.
    minTotalSeconds: 3,
    maxTotalSeconds: 30,
    minCutSeconds: 1,
    maxCuts: null,
    maxCutChars: 512,
    maxPromptChars: null,
    // fal's per-shot list, built from Kling's triples exactly as for 3.0 Omni (kling-fal.ts).
    shotFormat: "triple",
    refTokenDialect: "kling-image",
    refTokenBase: 1,
  },
  {
    id: HAPPY_WAN_MODEL_ID,
    label: "HappyWan",
    // duration an integer 2–45. No shot count or prompt ceiling is stated.
    minTotalSeconds: 2,
    maxTotalSeconds: 45,
    minCutSeconds: 1,
    maxCuts: null,
    maxCutChars: null,
    maxPromptChars: null,
    shotFormat: "wan-shot",
    refTokenDialect: "seedance-image",
    refTokenBase: 1,
  },
  {
    id: HAPPY_WAN_PRIME_MODEL_ID,
    label: "HappyWan Prime",
    minTotalSeconds: 2,
    maxTotalSeconds: 45,
    minCutSeconds: 1,
    maxCuts: null,
    maxCutChars: null,
    maxPromptChars: null,
    shotFormat: "wan-shot",
    refTokenDialect: "seedance-image",
    refTokenBase: 1,
  },
  {
    id: H3_MAX_MODEL_ID,
    label: "H3 Max",
    // duration 0.92–15 on fal (whole seconds here, as the catalog row); MiniMax: "Prompt maximum:
    // 7,000 characters".
    minTotalSeconds: 1,
    maxTotalSeconds: 15,
    minCutSeconds: 1,
    maxCuts: null,
    maxCutChars: null,
    maxPromptChars: 7000,
    shotFormat: "h3-shot",
    refTokenDialect: "seedance-image",
    refTokenBase: 1,
  },
];

/** The models offered for new work: every multishot model except a retiring one. */
export const CURRENT_MULTISHOT_MODELS = MULTISHOT_MODELS.filter((m) => !m.retiring);

/** D639 — every model a Multishot node can be set to: MULTISHOT_MODELS, then the hand-picked ones. */
export const SELECTABLE_MULTISHOT_MODELS: MultishotCapability[] = [...MULTISHOT_MODELS, ...HAND_PICKED_MULTISHOT_MODELS];

export const DEFAULT_MULTISHOT_MODEL = GEMINI_OMNI_12_MODEL_ID;

/**
 * The capability for a node's `targetModel`.
 *
 * An absent id is every Multishot node that existed before the field did, so the fallback is not
 * defensive padding — it IS the migration, and it is why no data is backfilled. An UNKNOWN id
 * (a model pruned from the roster) falls back the same way rather than throwing.
 */
export function multishotCapabilityFor(
  targetModel: string | undefined | null,
): MultishotCapability {
  return (
    SELECTABLE_MULTISHOT_MODELS.find((m) => m.id === targetModel) ??
    MULTISHOT_MODELS.find((m) => m.id === DEFAULT_MULTISHOT_MODEL)!
  );
}

/**
 * D486 — the models a plan written for `targetModel` can generate on UNCHANGED, the plan's own
 * model first.
 *
 * A plan is model-specific through two things only: the shot format `renderPlan` lays its beats
 * out in, and the reference-token dialect its citations are stored in (the writer is chosen from
 * the same pair, `multishotPromptFor`). Models that share both read the same plan. Today that is
 * Omni 1.1 and 1.2. Whether the plan's LENGTH fits is a separate question that `checkLadder`
 * answers against the model actually chosen.
 */
export function multishotModelsSharingPlan(targetModel: string | undefined | null): string[] {
  const cap = multishotCapabilityFor(targetModel);
  return [
    cap.id,
    ...SELECTABLE_MULTISHOT_MODELS.filter(
      (m) => m.id !== cap.id && m.shotFormat === cap.shotFormat && m.refTokenDialect === cap.refTokenDialect,
    ).map((m) => m.id),
  ];
}

/**
 * The two models a Multishot Prompt node's view reasons about (D236/D237):
 *
 *   plan — the model the plan on screen was written for (its own stamp), else, with no plan
 *          yet, the connected node's model: what the next Generate would produce.
 *   node — the connected Multishot node's current model, or null when NO node is connected.
 *
 * `node` must be null rather than defaulted when disconnected (BUG-006). An absent `targetModel`
 * then means "no node", not "a node on the default", and defaulting it made a Seedance plan
 * report that "the Multishot node is now set to Gemini Omni" about a node that was not there.
 * A mismatch needs a real node to disagree with.
 */
export function multishotPromptModels(input: {
  connected: boolean;
  nodeModel: string | undefined | null;
  /** `null` = no plan yet; `undefined` = a plan with no stamp (Gemini Omni's, like the money path). */
  planModel: string | undefined | null;
}): { plan: MultishotCapability; node: MultishotCapability | null; mismatch: boolean } {
  const node = input.connected ? multishotCapabilityFor(input.nodeModel) : null;
  const hasPlan = input.planModel !== null;
  const plan = hasPlan
    ? multishotCapabilityFor(input.planModel)
    : (node ?? multishotCapabilityFor(undefined));
  // D486 — a node switched to a model that reads the same plan (Omni 1.1 ↔ 1.2) is not a mismatch.
  const mismatch = hasPlan && node !== null && !multishotModelsSharingPlan(plan.id).includes(node.id);
  return { plan, node, mismatch };
}

/**
 * D260 — the one-line window under a model's name in the select.
 *
 * Built from the same fields `checkLadder` measures a ladder against, so the dropdown cannot
 * promise a window the check then rejects. A `null` cap renders as ABSENCE, never as a number:
 * "the vendor states no limit" and "we guessed one" must not look alike (D235).
 *
 * Character ceilings are deliberately omitted — they constrain the PROMPT, not the ladder, and an
 * operator picking a model is choosing a shape for their cuts.
 */
export function describeCapability(cap: MultishotCapability): string {
  const parts = [`${cap.minTotalSeconds}–${cap.maxTotalSeconds}s`];
  if (cap.maxCuts !== null) parts.push(`max ${cap.maxCuts} shots`);
  return parts.join(" · ");
}

export type LadderCheck = { ok: true } | { ok: false; reason: string };

/**
 * Whether this ladder is legal on this model.
 *
 * The reason is operator-facing and is shown verbatim on the Multishot node, the Multishot focus
 * view and Video Gen's disabled Generate — one sentence, written once, so the three surfaces
 * cannot describe the same violation three different ways.
 *
 * Reports the FIRST violation only. An operator fixes one thing at a time, and a stacked list of
 * everything wrong with a ladder reads as a failure rather than as an instruction.
 *
 * A ladder that is legal on one model and not another is not silently rewritten (D237).
 */
export function checkLadder(
  cuts: { seconds: number }[],
  cap: MultishotCapability,
): LadderCheck {
  if (cuts.length === 0) {
    return { ok: false, reason: "This sequence has no shots." };
  }
  if (cap.maxCuts !== null && cuts.length > cap.maxCuts) {
    return {
      ok: false,
      // D279 — was "Regroup the shots on the Script.", which was the only route before shots
      // could be removed on the node itself. This sentence renders verbatim on the Multishot
      // card, the Multishot focus view and Video Gen's disabled Generate, so it must name an
      // action reachable from all three.
      reason: `${cuts.length} shots · ${cap.label} allows ${cap.maxCuts}. Remove a shot, or switch the model.`,
    };
  }
  const short = cuts.find((c) => c.seconds < cap.minCutSeconds);
  if (short) {
    return { ok: false, reason: `Every shot must be at least ${cap.minCutSeconds}s.` };
  }
  const total = cuts.reduce((sum, c) => sum + c.seconds, 0);
  if (total < cap.minTotalSeconds) {
    return { ok: false, reason: `${total}s · ${cap.label} needs at least ${cap.minTotalSeconds}s.` };
  }
  if (total > cap.maxTotalSeconds) {
    return { ok: false, reason: `${total}s · ${cap.label} allows ${cap.maxTotalSeconds}s.` };
  }
  return { ok: true };
}

/**
 * D261 — the model a NEW Multishot node starts on: the tightest window that accepts its ladder.
 *
 * Candidates are the models `checkLadder` accepts — the same check the node displays — so the pick
 * can never land on a model that immediately reports a violation, and a cut cap (Kling's 6) rules
 * a model out exactly as a length does. Among those, the smallest `maxTotalSeconds` wins, the first
 * listed on a tie: today that is Omni 1.2 up to 15s and Seedance past it. Kling 3.0 Omni has the
 * same window with stricter caps, so it never wins a new node; it stays selectable. A retiring
 * model (Omni 1.1) is never a candidate. Seedance, at ~3x Omni 1.2, is kept for longer ladders.
 *
 * Called at CREATION only (fan-out and the Script switch's conversion), and the result is stored
 * as `targetModel`. It is never re-run on an existing node: a Multishot Prompt is written in one
 * model's shot format (D236), so a model that shifted as cuts were edited would strand the prompt,
 * and it would overwrite the operator's own choice. Nothing fits → the default, and `checkLadder`
 * says why, rather than choosing a model that fails anyway.
 */
export function bestFitMultishotModel(cuts: { seconds: number }[]): string {
  const fits = CURRENT_MULTISHOT_MODELS.filter((m) => checkLadder(cuts, m).ok);
  if (fits.length === 0) return DEFAULT_MULTISHOT_MODEL;
  return fits.reduce((best, m) => (m.maxTotalSeconds < best.maxTotalSeconds ? m : best)).id;
}

/**
 * The sentence itself, given a capability and its alternatives.
 *
 * Split out from `multishotRestrictionReason` so the multi-alternative branch below can be
 * exercised before a third model exists — otherwise it is unreachable code that first runs in
 * front of an operator. The public function is the one callers use; this takes its alternatives
 * as an argument so a test can supply a third.
 */
export function restrictionSentenceFor(
  cap: MultishotCapability,
  others: MultishotCapability[],
): string {
  const route =
    others.length === 1
      ? `to generate on ${others[0].label}, switch the Multishot node's model and regenerate the prompt`
      : "to use another model, switch the Multishot node's model and regenerate the prompt";
  return `Connected to a Multishot Prompt written for ${cap.label}. The shot format is model-specific — ${route}.`;
}

/**
 * D239 — the sentence under Video Gen's locked model chip.
 *
 * It states which model THIS PLAN was written for and names the one action that changes it. The
 * old copy explained a capability ("only Omni can generate a multi-shot plan"), which stopped
 * being true the moment there were two multishot models.
 *
 * Built from MULTISHOT_MODELS rather than a hardcoded pair: with exactly one alternative it names
 * it, and with more than one it points at the node instead of listing them. A third model must not
 * silently produce a sentence that names only one way out.
 */
export function multishotRestrictionReason(targetModel: string | undefined | null): string {
  const cap = multishotCapabilityFor(targetModel);
  // D486 — models that read the same plan are choices on the picker, not ways out of it.
  const sharing = multishotModelsSharingPlan(cap.id);
  const others = SELECTABLE_MULTISHOT_MODELS.filter((m) => !sharing.includes(m.id));
  return restrictionSentenceFor(cap, others);
}
