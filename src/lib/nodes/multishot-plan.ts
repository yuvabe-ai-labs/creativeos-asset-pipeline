// D231 — what the Multishot Prompt node's writer returns, and how it becomes a prompt.
//
// The model returns JSON ONLY. The flat prompt is rendered from that JSON by `renderPlan`, so the
// breakup view the operator reads and the string that gets billed cannot disagree — they are the
// same object rendered twice. Asking for prose AND JSON would give two representations the model
// produces independently, and they diverge eventually.
import type { MultishotCut } from "./multishot-cuts";
import type { MultishotCapability, LadderCheck } from "./multishot-models";
import { dialectForCapability } from "./prompt-token-dialect";
import { renderRefs, toStoredRefs, citedRefIds, type RefEntry } from "./ref-binding";
import { renderVoiceover } from "./voiceover";
import { NO_ON_SCREEN_TEXT_LINE, SHORT_SOUND_LINE_MAX_CHARS } from "@/lib/video-gen/compose-omni-prompt";
import type { VoLine } from "./reel-script";
import { asRefRoles, type RefRoleEntry } from "./ref-roles";
import { isMultishotCamera, withCamera } from "./multishot-camera";
import type { PlacedLine, StoredLine, StoredPerson } from "@/lib/dialogue/types";
import { shotSpeech, withoutQuotedLines } from "@/lib/dialogue/render";

export type { PlacedLine, StoredLine, StoredPerson };

export type MultishotBeat = {
  cutId: string;
  text: string;
  /**
   * D652 — the camera move the operator chose for this shot (a VIDEO_CONTROLS camera value), or
   * absent for "the writer decides". Kept OUT of the text: `renderPlan` adds its sentence when the
   * prompt is built (`withCamera`), so the writer cannot reword it and no token sits in the prose.
   */
  camera?: string;
  /**
   * D656 — where the camera chip sits in this shot's text in the editor (an offset into `text`), for
   * display only: the operator picks the move from the `@` menu at the cursor. Nothing that builds
   * the prompt reads it; `withCamera` still places the camera sentence per model. Absent = the
   * start of the shot. Kept only with a `camera`.
   */
  cameraAt?: number;
  /** D687 — the lines said in this shot, as the writer placed them and code checked them. */
  speech?: PlacedLine[];
  /** D687 — who the script puts on screen in this shot, by cast id; null when it does not say. */
  people?: string[] | null;
};

/** D656 — a stored chip position: a whole, non-negative number, or undefined. */
function asCameraAt(raw: unknown): number | undefined {
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 0 ? raw : undefined;
}

export type MultishotPlan = {
  version: 1;
  /**
   * D442 — "Rules for every shot": the OPERATOR's text, rendered ABOVE the ladder exactly as typed.
   *
   * Named `look` because it was the writer's look & atmosphere block (D231, D262), and stored plans
   * keep the key so nothing migrates. The writer no longer writes it: its light, palette and grade
   * words re-lit the product itself, and operators deleted it or used the field for rules ("the
   * phone stays in his left hand"). A whole regenerate carries it forward; empty sends nothing.
   */
  look: string;
  beats: MultishotBeat[];
  /**
   * D443 — what each attached image is, from the writer's reading of it, keyed by image id. Feeds
   * the "Reference roles:" line the video request carries (`referenceRolesLine`). Absent on plans
   * written before it existed; an image with no entry is simply not labelled.
   */
  refRoles?: RefRoleEntry[];
  /**
   * D615 — what the writer could not decide, in its own words: a shot it could not tie to one
   * product or person, a shot that does not fit its length, an input it could not follow. Shown to
   * the operator above the beats. Absent or empty when there is nothing to check.
   */
  writerNotes?: string[];
  /**
   * D236 — the model whose writer produced these beats. Absent = Gemini Omni: every plan written
   * before this field existed was Omni's, because it was the only multishot model. That fallback
   * IS the migration; nothing is backfilled.
   *
   * It lives on the PLAN, not only on the Multishot node, because the node's `targetModel` is a
   * setting the operator can change at any time while the beats stay exactly as written. Every
   * consumer that decides a format (`renderPlan`), a token dialect (`refsCitedIn`) or a legal
   * model (the video-generate guard) must read THIS, or switching the Select after a plan exists
   * silently reinterprets it — Omni beats holding `<IMAGE_REF_0>` rendered into a Kling triple as
   * literal prose, with every guard passing because they all compared against the node instead.
   */
  targetModel?: string;
  /**
   * D687 — what each line id meant when the plan was written: its speaker and exact words, as code
   * filled them in. A plan with lines renders each shot's speech in that shot and no voiceover block
   * above the shots. Absent on plans written before D687, which render as they always did.
   */
  lines?: StoredLine[];
  /** D687 — the people of this clip when the plan was written: handle, picture, look and voice. */
  people?: StoredPerson[];
};

export type PlanParseResult =
  | { ok: true; plan: MultishotPlan }
  | { ok: false; reason: string };

/**
 * Validate a returned plan against the node's cuts.
 *
 * Rejected WHOLE on any failure. A partially applied plan leaves the node holding a mixture of
 * new and stale beats that neither the model nor the operator authored, and nothing downstream
 * could tell which was which.
 *
 * Note what is NOT in the schema: `seconds` (code takes it from the cuts, so the writer cannot
 * break the operator's budget) and `refs` (derived from the text by `refsCitedIn`, so a beat's
 * citations cannot disagree with its own prose).
 */
/** D615 — the writer's notes as a clean list: strings only, trimmed, blanks dropped, at most ten. */
export function asWriterNotes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((n): n is string => typeof n === "string")
    .map((n) => n.trim())
    .filter(Boolean)
    .slice(0, 10);
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";

/** D687 — a beat's stored speech, narrowed: entries without a line id are dropped. */
function asPlacedLines(raw: unknown): PlacedLine[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.flatMap((x): PlacedLine[] => {
    if (!isObj(x) || typeof x.lineId !== "string" || !x.lineId) return [];
    const listeners = Array.isArray(x.listeners)
      ? x.listeners.flatMap((l) => (isObj(l) && typeof l.who === "string" && l.who ? [{ who: l.who, does: str(l.does) }] : []))
      : [];
    return [{
      lineId: x.lineId, to: str(x.to) || "nobody", onScreen: x.onScreen === true,
      delivery: str(x.delivery), gesture: str(x.gesture), listeners,
      runsInto: typeof x.runsInto === "string" && x.runsInto ? x.runsInto : null,
    }];
  });
  return out.length > 0 ? out : undefined;
}

/** D687 — a beat's on-screen cast ids: a list, null ("the script does not say") or absent. */
function asOnScreen(raw: unknown): string[] | null | undefined {
  if (raw === null) return null;
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : undefined;
}

function asStoredLines(raw: unknown): StoredLine[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.flatMap((l): StoredLine[] => (isObj(l) && typeof l.id === "string" && typeof l.text === "string"
    ? [{
        id: l.id, castId: typeof l.castId === "string" && l.castId ? l.castId : null, speaker: str(l.speaker),
        narrator: l.narrator === true, text: l.text, delivery: str(l.delivery), language: str(l.language),
        ...(typeof l.saidBy === "string" ? { saidBy: l.saidBy } : {}),
        ...(l.edited === true ? { edited: true } : {}),
      }]
    : []));
  return out.length > 0 ? out : undefined;
}

function asStoredPeople(raw: unknown): StoredPerson[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.flatMap((x): StoredPerson[] => (isObj(x) && typeof x.castId === "string" && typeof x.handle === "string"
    ? [{ castId: x.castId, handle: x.handle, name: str(x.name), refId: str(x.refId), look: str(x.look), voice: str(x.voice) }]
    : []));
  return out.length > 0 ? out : undefined;
}

export function parsePlan(raw: unknown, cuts: MultishotCut[]): PlanParseResult {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, reason: "The writer did not return a plan." };
  }
  const candidate = raw as Partial<MultishotPlan>;

  // D262 — blank is legal ("the script states no look"); malformed is not. An absent key reads as
  // blank, but a number or an object where the look belongs is a broken response.
  if (candidate.look !== undefined && typeof candidate.look !== "string") {
    return { ok: false, reason: "The plan's look is not text." };
  }
  const look = (candidate.look ?? "").trim();

  if (!Array.isArray(candidate.beats)) {
    return { ok: false, reason: "The plan has no beats." };
  }

  const byId = new Map<string, string>();
  const cameraById = new Map<string, string>();
  const cameraAtById = new Map<string, number>();
  const speechById = new Map<string, PlacedLine[]>();
  const peopleById = new Map<string, string[] | null>();
  for (const beat of candidate.beats) {
    const cutId = (beat as MultishotBeat)?.cutId;
    const text = (beat as MultishotBeat)?.text;
    const camera = (beat as MultishotBeat)?.camera;
    if (typeof cutId !== "string" || typeof text !== "string") {
      return { ok: false, reason: "A beat is missing its shot or its text." };
    }
    // KEPT, though the generate path can no longer reach it: `planSchemaForCuts` enum-constrains
    // `cutId` to the node's own ids, so a fresh plan physically cannot carry a foreign one. This
    // still guards every OTHER caller — `mergeRefinedPlan` re-validating a plan the client sent,
    // and a stored plan revalidated against cuts the operator has since edited on the Multishot
    // node, where a beat genuinely can outlive its shot. Do not delete it as dead code.
    if (!cuts.some((c) => c.id === cutId)) {
      return { ok: false, reason: "The writer referenced a shot that isn't in this node." };
    }
    byId.set(cutId, text);
    // D652 — copied like the fields below, or every refine round-trip would drop it. A value that
    // is not one of the moves (Auto, a stale name) is left out, so it can never reach the prompt.
    if (isMultishotCamera(camera)) {
      cameraById.set(cutId, camera);
      // D656 — the chip's place in the editor, copied for the same reason (display only).
      const at = asCameraAt((beat as MultishotBeat)?.cameraAt);
      if (at !== undefined) cameraAtById.set(cutId, at);
    }
    // D687 — copied for the same reason: every refine round-trips through here.
    const speech = asPlacedLines((beat as MultishotBeat)?.speech);
    if (speech) speechById.set(cutId, speech);
    const onScreen = asOnScreen((beat as MultishotBeat)?.people);
    if (onScreen !== undefined) peopleById.set(cutId, onScreen);
  }

  if (byId.size !== cuts.length) {
    return { ok: false, reason: "The plan does not cover every shot in this node." };
  }

  const refRoles = asRefRoles(candidate.refRoles);
  const writerNotes = asWriterNotes(candidate.writerNotes);
  const lines = asStoredLines(candidate.lines);
  const people = asStoredPeople(candidate.people);

  // Reordered to CUT order, not rejected: cut order is the edit, and the order the beats happen
  // to arrive in is an artifact of generation.
  //
  // `targetModel` (D236) is PRESERVED, not rebuilt: this function returns a fresh object, so a
  // field it does not copy is a field it silently deletes. Every narrow refine round-trips its
  // plan through here (mergeRefinedPlan spreads `...plan` and re-validates the whole), and a
  // stamp dropped on the first look rewrite would leave the plan reading as Omni's forever after.
  // Left ABSENT when absent rather than defaulted to Gemini Omni here, so "unstamped" stays
  // distinguishable in stored data from "stamped for the default" — both resolve to Omni via
  // `multishotCapabilityFor`, so no consumer has to care which it is.
  return {
    ok: true,
    plan: {
      version: 1,
      look,
      beats: cuts.map((c) => {
        const camera = cameraById.get(c.id);
        const cameraAt = cameraAtById.get(c.id);
        const speech = speechById.get(c.id);
        return {
          cutId: c.id,
          text: byId.get(c.id)!,
          ...(camera ? { camera } : {}),
          ...(camera && cameraAt !== undefined ? { cameraAt } : {}),
          ...(speech ? { speech } : {}),
          ...(peopleById.has(c.id) ? { people: peopleById.get(c.id)! } : {}),
        };
      }),
      // D443 — copied for the same reason as the stamp below: a field this does not copy, every
      // refine round-trip silently deletes.
      ...(refRoles ? { refRoles } : {}),
      // D615 — the writer's notes ride every refine round-trip like the roles above.
      ...(writerNotes.length > 0 ? { writerNotes } : {}),
      // D687 — the lines and people the speech was written against.
      ...(lines ? { lines } : {}),
      ...(people ? { people } : {}),
      ...(typeof candidate.targetModel === "string"
        ? { targetModel: candidate.targetModel }
        : {}),
    },
  };
}

/**
 * The look, a blank line, then the ladder — or the ladder alone when the look is empty (D262). A
 * blank look is sent as nothing: a prompt opening on two empty lines reads to the model as a
 * missing section, and on Kling it spends character budget on whitespace.
 */
function withLook(look: string, ladder: string): string {
  const trimmed = look.trim();
  return trimmed ? `${trimmed}\n\n${ladder}` : ladder;
}

/** D286 — how lines spanning the whole sequence are introduced in the rendered prompt. */
// D472 — "Across every shot —" read as scene direction; this says plainly that the lines run over
// the whole clip, in order, rather than belonging to one cut.
export const SEQUENCE_VO_PREFIX = "Spoken over the whole sequence, in order: ";

/**
 * D475 — the same introduction with the clip's own timeline on it, for the request. Above an
 * untimed ladder the line had no place in time, and the model spoke it late: a 4s clip's line began
 * at 2.7s and was cut off at the end (CaratLane Reel 02). The window is the ladder's, in seconds.
 */
export function sequenceVoPrefix(totalSeconds: number): string {
  return `Spoken over the whole sequence (0-${totalSeconds}s), starting at once and finished before ${totalSeconds}s, in order: `;
}

/** D484 — whether a prompt paragraph is the sequence voiceover `sequenceVoPrefix` introduces. */
export function isSequenceVoParagraph(paragraph: string): boolean {
  return /^Spoken over the whole sequence \(0-\d+s\), /.test(paragraph.trim());
}

/**
 * D484 — the same introduction in fewer characters, for fal's Kling shot list (512 per shot). It
 * keeps the window, the first-second start, the finish and the order, so the shot needs no
 * separate SPEECH_TIMING sentence on top.
 */
export function shortSequenceVoPrefix(totalSeconds: number): string {
  return `Spoken in order over the whole clip (0-${totalSeconds}s), starting at once, done by ${totalSeconds}s: `;
}

/** `sequenceVoPrefix` on a voiceover paragraph swapped for `shortSequenceVoPrefix`. */
export function withShortSequenceVoPrefix(paragraph: string): string {
  return paragraph.replace(
    /^Spoken over the whole sequence \(0-(\d+)s\), starting at once and finished before \d+s, in order: /,
    (_, total: string) => shortSequenceVoPrefix(Number(total)),
  );
}

/**
 * D286 — the sequence voiceover, a blank line, then the ladder. Sits between the look and the
 * ladder so it reads as direction for the whole clip, not as part of shot 1. `semicolonSafe` is
 * Kling's: a `;` in prose ahead of the triples would be read as a shot terminator.
 */
function withSequenceVoiceover(
  lines: VoLine[] | undefined,
  ladder: string,
  totalSeconds: number,
  semicolonSafe = false,
): string {
  const rendered = renderVoiceover(lines);
  if (!rendered) return ladder;
  const text = semicolonSafe ? rendered.replace(/;/g, ",") : rendered;
  return `${sequenceVoPrefix(totalSeconds)}${text}\n\n${ladder}`;
}

/** D688 — how a request numbers the speakers' voices: cast id → its @Audio number (Seedance). */
export type RenderSpeechOptions = {
  voiceRefs?: Record<string, number>;
  /** A model with a per-shot character limit gets the short forms (set by renderPlan from the cap). */
  short?: boolean;
  /** The shots' lengths, so a shot of two or more lines says when each is said (D693). */
  cuts?: MultishotCut[];
};

/**
 * D687 — a plan with lines, each shot's speech joined to its beat as sent, and `lines` taken off so
 * it is never joined twice. Speech carries stored picture chips, so everything after this (numbering,
 * cited and missing pictures, budgets) treats it like the beat's own words. A plan without lines is
 * returned as it is.
 */
export function withSpokenBeats(plan: MultishotPlan, opts?: RenderSpeechOptions): MultishotPlan {
  if (!plan.lines?.length) return plan;
  const lines = plan.lines;
  const people = plan.people ?? [];
  return {
    ...plan,
    lines: undefined,
    beats: plan.beats.map((b, i) => {
      const seconds = opts?.cuts?.find((c) => c.id === b.cutId)?.seconds;
      const own = withoutQuotedLines(b.text, lines.map((l) => l.text));
      const speech = shotSpeech({ beat: b, prevBeat: plan.beats[i - 1] ?? null, lines, people, voiceRefs: opts?.voiceRefs, short: opts?.short, seconds });
      return { ...b, text: [own.trim(), speech].filter(Boolean).join(" ") };
    }),
  };
}

/**
 * The compiled prompt: the look, a blank line, then the beats in the target model's own format.
 *
 * One function for both the string sent to the model and the ordering the breakup view renders,
 * so the look cannot end up in two different places.
 *
 * Times are cumulative (Omni) or per-shot (Kling) but come from the CUTS in both cases, never
 * from the plan — which is what makes the ladder agree with the request's duration by
 * construction rather than by check.
 *
 * ALWAYS RETURNS A STRING, including for a plan that violates the model's character budgets. This
 * is the display path as well as the send path: the focus view renders it live while the operator
 * types, and blanking the panel at the moment they are trying to read the text they need to
 * shorten would be the worst possible time to withhold it. `checkPlanLimits` below is the gate the
 * money path calls.
 *
 * BUG-010 — beats store image citations as ids; `refIds` is the order the references are sent in
 * NOW, and every citation is numbered against it here. Every production caller passes it; the
 * default only serves text that holds no stored ids (legacy positions echo unchanged).
 *
 * D286 — `sequenceVoiceover` renders once between the look and the ladder (`withSequenceVoiceover`).
 */
export function renderPlan(
  plan: MultishotPlan,
  cuts: MultishotCut[],
  cap: MultishotCapability,
  refIds: string[] = [],
  sequenceVoiceover?: VoLine[],
  opts?: RenderSpeechOptions,
): string {
  // D687 — a plan with lines says each line in its own shot, so no block runs above the shots.
  if (plan.lines?.length) sequenceVoiceover = undefined;
  plan = renderPlanRefs(withSpokenBeats(plan, { ...opts, short: cap.maxCutChars !== null, cuts }), cap, refIds);
  // D652 — each beat as sent: the operator's camera sentence placed for this model's format.
  const byId = new Map(plan.beats.map((b) => [b.cutId, withCamera(b.text, b.camera, cap.shotFormat)]));
  const total = cuts.reduce((n, c) => n + c.seconds, 0);

  if (cap.shotFormat === "triple") {
    // D238 — Kling's API format: lowercase `shot`, a comma-separated triple of number, seconds
    // and text, semicolon-terminated. NOT the `Shot N (Xs):` form in kling-omni-system-prompt.md
    // and the CHUPPS reference — those are the web console's syntax, and sending them would put
    // prose in front of a parser that then reads the whole prompt as ONE shot. A wrong-but-
    // accepted payload is the failure mode that does not announce itself.
    //
    // The look leads as prose. Kling's format has no slot for it and repeating a ~300-character
    // look inside every beat would eat most of the 512-character budget six times over. This is
    // the spec's one acknowledged guess (§6) — if the first real generation shows it ignored or
    // absorbed into shot 1, fold a compressed look into each beat instead.
    const shots = cuts
      .map((cut, i) => {
        // A semicolon inside beat prose would terminate the shot early and silently change the
        // cut count. Commas are safe: only the first two are structural, and the parser takes the
        // rest of the triple as text.
        //
        // This is the ONLY rewrite applied to a beat, and deliberately so. A trailing period was
        // stripped here at one point to avoid stacking ".;" at the seam — but that is cosmetic,
        // not structural: a parser splitting on `;` reads ".;" correctly. Rewriting the
        // operator's authored prose for tidiness is the same mistake `imageRefDialect` refuses to
        // make when it echoes an unknown token rather than renumbering it. Only correctness earns
        // a rewrite.
        //
        // D307 — no voiceover rides a cut: a Multishot's lines span the whole sequence and render
        // once above the ladder (withSequenceVoiceover, semicolon-safe for this parser).
        const text = (byId.get(cut.id) ?? "").trim().replace(/;/g, ",");
        return `shot ${i + 1}, ${cut.seconds}, ${text};`;
      })
      .join("\n");
    return withLook(plan.look, withSequenceVoiceover(sequenceVoiceover, shots, total, true));
  }

  if (cap.shotFormat === "bare-timecode") {
    // D244 — Seedance 2.5's bare `0-2s:` prefix, no brackets. Cumulative from the CUTS like
    // Omni's ladder, so the final timestamp equals the request's duration by construction.
    //
    // NOT the only form the vendor uses, and the original comment here overstated that. Its
    // tutorial writes bare `N-Ms:` ranges about as often as `0:00-0:03` MM:SS ones, plus a few
    // `Shot N [0:00-0:03]`. Unlike Kling — whose API genuinely parses one comma/semicolon grammar
    // and reads anything else as a single shot (D238) — Seedance appears to read timing from
    // prose rather than a strict format, so this is a choice among forms it understands, not the
    // one form it accepts. Bare seconds were chosen because they need no minute arithmetic from a
    // cut ladder already measured in seconds. If a real generation shows it cutting more reliably
    // on MM:SS, switching is a one-branch change and nothing downstream depends on this shape.
    //
    // No text rewrite. Kling's branch replaces semicolons because a stray `;` terminates a shot
    // in its comma/semicolon triple grammar; nothing here is delimited that way, so the
    // operator's prose — and its `@Image N` handles — pass through byte-for-byte.
    let at = 0;
    const ladder = cuts
      .map((cut) => {
        const from = at;
        at += cut.seconds;
        return `${from}-${at}s: ${(byId.get(cut.id) ?? "").trim()}`;
      })
      .join("\n");
    return withLook(plan.look, withSequenceVoiceover(sequenceVoiceover, ladder, total));
  }

  if (cap.shotFormat === "wan-shot") {
    // D639 — Alibaba's multi-shot formula, "Overall description + Shot number + Timestamp + Shot
    // content", in its own form "Shot 1 [0–3 s] xxxx, Shot 2 [3–6 s] xxx" (Model Studio video
    // prompt guide, Wan 3.0/2.7/2.6). The look is the overall description. Ranges touch, as in the
    // formula, and come from the cuts, so the last one ends at the request's duration.
    let at = 0;
    const ladder = cuts
      .map((cut, i) => {
        const from = at;
        at += cut.seconds;
        return `Shot ${i + 1} [${from}–${at} s] ${(byId.get(cut.id) ?? "").trim()}`;
      })
      .join("\n");
    return withLook(plan.look, withSequenceVoiceover(sequenceVoiceover, ladder, total));
  }

  if (cap.shotFormat === "h3-shot") {
    // D639 — MiniMax's H3 guide: "[Shot 1] marks the opening shot and has no timestamp. Later shots
    // use [Shot N] At MM:SS.mmm, ... to mark cut times", each a cut instant, not a range. The
    // writer opens each later beat with "the camera cuts to …" (MiniMax's wording for a cut).
    let at = 0;
    const ladder = cuts
      .map((cut, i) => {
        const text = (byId.get(cut.id) ?? "").trim();
        const marker = i === 0 ? "[Shot 1]" : `[Shot ${i + 1}] At ${h3CutTime(at)},`;
        at += cut.seconds;
        return `${marker} ${text}`;
      })
      .join("\n");
    return withLook(plan.look, withSequenceVoiceover(sequenceVoiceover, ladder, total));
  }

  let at = 0;
  const ladder = cuts
    .map((cut) => {
      const from = at;
      at += cut.seconds;
      return `[${from}-${at}s] ${(byId.get(cut.id) ?? "").trim()}`;
    })
    .join("\n");

  return withLook(plan.look, withSequenceVoiceover(sequenceVoiceover, ladder, total));
}

/** D639 — a cut time in MiniMax's MM:SS.mmm form: 3 → "00:03.000", 75.5 → "01:15.500". */
export function h3CutTime(seconds: number): string {
  const ms = Math.round(seconds * 1000);
  const mm = String(Math.floor(ms / 60000)).padStart(2, "0");
  const ss = String(Math.floor((ms % 60000) / 1000)).padStart(2, "0");
  return `${mm}:${ss}.${String(ms % 1000).padStart(3, "0")}`;
}

/**
 * BUG-010 — writer output (positions, over the references it was sent) → stored image ids, in the
 * look and every beat. Since D233 the writer names products in prose, so a token here is usually
 * one the operator cited and the writer carried through a refine.
 */
export function storePlanRefs(
  plan: MultishotPlan,
  cap: MultishotCapability,
  refs: RefEntry[],
): MultishotPlan {
  const dialect = dialectForCapability(cap, refs.map((r) => r.id));
  const labelOf = (id: string) => refs.find((r) => r.id === id)?.label;
  return {
    ...plan,
    look: toStoredRefs(plan.look, dialect, labelOf),
    beats: plan.beats.map((b) => ({ ...b, text: toStoredRefs(b.text, dialect, labelOf) })),
  };
}

/** Stored ids → positions over `refIds`, keeping the plan's shape (for the writer and renderPlan). */
/**
 * D692 — a person named in a shot's words is named by their front picture. The writer sometimes picks
 * the profile sheet instead, so one person is cited two ways in one prompt. The sheet is still sent.
 */
export function frontForSheet(text: string, refIds: string[]): string {
  return text.replace(/@\[([^\]]*)\]\(([^)\s]+):sheet\)/g, (all, label: string, id: string) =>
    refIds.length === 0 || refIds.includes(id) ? `@[${label.replace(/\s*(?:profile|character)?\s*sheet$/i, "").trim() || label}](${id})` : all);
}

export function renderPlanRefs(
  plan: MultishotPlan,
  cap: MultishotCapability,
  refIds: string[],
): MultishotPlan {
  const dialect = dialectForCapability(cap, refIds);
  return {
    ...plan,
    look: renderRefs(frontForSheet(plan.look, refIds), dialect).text,
    beats: plan.beats.map((b) => ({ ...b, text: renderRefs(frontForSheet(b.text, refIds), dialect).text })),
  };
}

/** Cited images no longer among `refIds`, across the look and every beat, deduplicated. */
export function planMissingRefs(
  plan: MultishotPlan,
  cap: MultishotCapability,
  refIds: string[],
): RefEntry[] {
  const dialect = dialectForCapability(cap, refIds);
  const out: RefEntry[] = [];
  // D687 — a person cited only in a shot's speech is cited all the same.
  plan = withSpokenBeats(plan);
  for (const text of [plan.look, ...plan.beats.map((b) => b.text)]) {
    for (const m of renderRefs(text, dialect).missing) {
      if (!out.some((o) => o.id === m.id)) out.push(m);
    }
  }
  return out;
}

/**
 * Every image id the plan cites — stored ids, plus legacy positions read in the plan's own dialect
 * against `refIds`. Replaces the positional `refsCitedIn`, which indexed the reference strip by
 * number and so drifted the same way citations did.
 */
export function planCitedRefIds(
  plan: MultishotPlan,
  cap: MultishotCapability,
  refIds: string[],
): Set<string> {
  const dialect = dialectForCapability(cap, refIds);
  // D687 — a person cited only in a shot's speech is sent all the same.
  plan = withSpokenBeats(plan);
  return new Set(
    [plan.look, ...plan.beats.map((b) => b.text)].flatMap((t) => citedRefIds(t, dialect)),
  );
}

/**
 * Whether this plan fits the target model's character budgets.
 *
 * Separate from `renderPlan` on purpose — see that function's note. The whole-prompt figure is
 * measured on the RENDERED string, because that is what is actually sent: the look, the triples
 * and their punctuation all count against the 3072.
 *
 * A model that states no character limits (`null`) passes everything. `null` is not "unknown, so
 * guess a number" — it is "the vendor publishes no ceiling", and inventing one here would refuse
 * prompts Omni accepts.
 */
export function checkPlanLimits(
  plan: MultishotPlan,
  cuts: MultishotCut[],
  cap: MultishotCapability,
  refIds: string[] = [],
  sequenceVoiceover?: VoLine[],
  opts?: RenderSpeechOptions,
): LadderCheck {
  // D687 — each shot's speech is sent inside it, so it counts against that shot's budget.
  if (plan.lines?.length) sequenceVoiceover = undefined;
  plan = withSpokenBeats(plan, { ...opts, short: cap.maxCutChars !== null, cuts });
  // Measured on what is SENT (BUG-010): a stored `@[Label](id)` is far longer than the `@image_1`
  // it becomes, and the budget is the vendor's, on the request.
  plan = renderPlanRefs(plan, cap, refIds);
  if (cap.maxCutChars !== null) {
    // D652 — the camera sentence is sent inside the shot, so it counts against the shot's budget.
    const byId = new Map(plan.beats.map((b) => [b.cutId, withCamera(b.text, b.camera, cap.shotFormat)]));
    // D484 — on fal a triple-format (Kling) ladder is sent as one entry per shot (providers/
    // kling-fal.ts buildShotList): a short rules line and the look in every shot, plus the sequence
    // voiceover and the speech timing in the first. So a shot's budget is what that entry carries,
    // not the beat alone. The rules line is counted at its longest form; the roles line is not
    // counted, because the provider drops it from a shot that would not fit.
    const triple = cap.shotFormat === "triple";
    const total = cuts.reduce((n, c) => n + c.seconds, 0);
    const look = triple ? plan.look.trim() : "";
    const vo = triple ? renderVoiceover(sequenceVoiceover) : "";
    const rulesReserve = triple ? "x".repeat(NO_ON_SCREEN_TEXT_LINE.length + 1 + SHORT_SOUND_LINE_MAX_CHARS) : "";
    for (const [i, cut] of cuts.entries()) {
      const beat = (byId.get(cut.id) ?? "").trim();
      // The short voiceover introduction already carries the timing, so no SPEECH_TIMING with it.
      const first = i === 0 && vo ? [`${shortSequenceVoPrefix(total)}${vo}`] : [];
      const shared = [look, ...first].filter(Boolean);
      const text = [rulesReserve, ...shared, beat].filter(Boolean).join("\n\n");
      if (text.length > cap.maxCutChars) {
        return {
          ok: false,
          reason:
            `Shot ${i + 1} is ${text.length} characters` +
            (triple ? " with the shared rules" + (look ? " and look" : "") : "") +
            ` · ${cap.label} allows ${cap.maxCutChars}. Shorten it, or rewrite that shot with AI.`,
        };
      }
    }
  }

  if (cap.maxPromptChars !== null) {
    // D286 — the sequence voiceover is sent, so it is measured. It sits in no beat, so the
    // per-cut loop above rightly ignores it.
    const rendered = renderPlan(plan, cuts, cap, [], sequenceVoiceover);
    if (rendered.length > cap.maxPromptChars) {
      return {
        ok: false,
        reason: `The whole prompt is ${rendered.length} characters · ${cap.label} allows ${cap.maxPromptChars}. Shorten the rules or the longest shots.`,
      };
    }
  }

  return { ok: true };
}

/** What a narrow (one-shot) refine returns. */
export type PlanFragment = { text?: string };

/**
 * Merge a narrowly-scoped rewrite into an existing plan, then validate the whole.
 *
 * A `"cut"` refine asks the model for ONLY the beat being rewritten, so the beats it did not touch
 * — and the operator's rules (D442) — are untouched by CONSTRUCTION — there is nothing to drift. This replaces asking
 * for the whole plan with "leave the rest unchanged", which is an instruction models drift on, and
 * whose drift silently overwrote beats the operator had hand-edited.
 *
 * Returns `PlanParseResult` rather than a plan so a merge that cannot be validated is refused
 * through the same path a bad generation already takes — and so the merged whole is checked against
 * the cuts, which is what keeps a narrow edit from producing a plan that disagrees with the budget.
 */
export function mergeRefinedPlan(
  plan: MultishotPlan,
  // D442 — "cut" only: the look-rewrite scope went with the writer's look block.
  _scope: "cut",
  fragment: PlanFragment,
  cutId: string | undefined,
  cuts: MultishotCut[],
): PlanParseResult {
  if (!cutId) return { ok: false, reason: "No shot was named for this rewrite." };
  const text = (fragment.text ?? "").trim();
  if (!text) return { ok: false, reason: "The writer returned an empty shot." };
  if (!plan.beats.some((b) => b.cutId === cutId)) {
    return { ok: false, reason: "That shot is not in this plan." };
  }

  return parsePlan(
    { ...plan, beats: plan.beats.map((b) => (b.cutId === cutId ? { ...b, text } : b)) },
    cuts,
  );
}

/**
 * Has the operator hand-edited the plan since it was last generated, restored or saved?
 *
 * Drives the Multishot Prompt focus view's Save button, the sheet's
 * close-confirm, and the lockout on every path that would replace the plan wholesale (D240, D242).
 *
 * Compared FIELD-WISE rather than by `JSON.stringify`: stringify is key-order dependent, so a plan
 * the server happened to serialise `beats`-before-`look` would read as edited; it would also
 * silently start comparing any field later added to MultishotPlan, editable or not. `version` and
 * `targetModel` are deliberately excluded for exactly that reason — a schema literal and a
 * generation stamp (D236), neither of which the operator can type into, so a difference in either
 * is not an unsaved edit.
 *
 * A null draft is never dirty: there is nothing to save. A draft with nothing saved is.
 */
export function planIsDirty(
  saved: MultishotPlan | null,
  draft: MultishotPlan | null,
): boolean {
  if (!draft) return false;
  if (!saved) return true;
  if (saved.look !== draft.look) return true;
  if (saved.beats.length !== draft.beats.length) return true;
  // D690 — a line's words or speaker changed on the prompt node, and the timing notes that follow.
  if (JSON.stringify(saved.lines ?? []) !== JSON.stringify(draft.lines ?? [])) return true;
  if (JSON.stringify(saved.writerNotes ?? []) !== JSON.stringify(draft.writerNotes ?? [])) return true;
  return saved.beats.some(
    (b, i) =>
      b.cutId !== draft.beats[i].cutId ||
      b.text !== draft.beats[i].text ||
      // D652 — a camera the operator picked is an edit to save.
      (b.camera ?? "") !== (draft.beats[i].camera ?? "") ||
      // D656 — and so is moving its chip in the text.
      (b.cameraAt ?? 0) !== (draft.beats[i].cameraAt ?? 0) ||
      // D687 §8 — and a line's choices or shot, changed with its pickers.
      JSON.stringify(b.speech ?? []) !== JSON.stringify(draft.beats[i].speech ?? []),
  );
}

/**
 * Write one beat's text, returning a new plan. Every other beat is returned BY REFERENCE.
 *
 * Extracted from the focus view's `updateBeat` after a real bug: an editor callback held a stale
 * render's plan, so writing one beat also wrote back that snapshot's version of every other beat —
 * clearing all the shots and pasting into the first resurrected the rest, which read as the paste
 * being duplicated across them.
 *
 * Two properties make that class of bug unrepresentable here, and both are tested:
 *   - it is PURE, so it cannot read a stale plan out of a closure; the caller passes the current
 *     one (the view uses the functional setState form to guarantee that), and
 *   - untouched beats keep their object identity, so "did this write touch a neighbour?" is
 *     answerable with `===` rather than by eyeballing text.
 *
 * An unknown `cutId` is a no-op returning the SAME plan object, not a clone: a write aimed at a
 * shot that is not in this plan should change nothing, and returning the same reference lets a
 * caller see that nothing changed.
 */
export function setBeatText(
  plan: MultishotPlan,
  cutId: string,
  text: string,
): MultishotPlan {
  if (!plan.beats.some((b) => b.cutId === cutId)) return plan;
  return {
    ...plan,
    beats: plan.beats.map((b) => (b.cutId === cutId ? { ...b, text } : b)),
  };
}

/**
 * D652 — set or clear one shot's camera, returning a new plan. Same contract as `setBeatText`: pure,
 * untouched beats keep their identity, an unknown `cutId` returns the same plan. `null` (or Auto, or
 * an unknown value) clears it, so the writer decides that shot's camera again.
 *
 * D656 — `at` is where its chip sits in the editor (display only); omitted or invalid, none is kept
 * and the chip shows at the start of the shot.
 */
export function setBeatCamera(
  plan: MultishotPlan,
  cutId: string,
  camera: string | null,
  at?: number | null,
): MultishotPlan {
  if (!plan.beats.some((b) => b.cutId === cutId)) return plan;
  const cameraAt = asCameraAt(at);
  return {
    ...plan,
    beats: plan.beats.map((b) => {
      if (b.cutId !== cutId) return b;
      // Everything but the camera is kept (D687: a shot's speech and on-screen people too).
      const { camera: _camera, cameraAt: _at, ...rest } = b;
      if (!isMultishotCamera(camera)) return rest;
      return cameraAt === undefined ? { ...rest, camera } : { ...rest, camera, cameraAt };
    }),
  };
}

/**
 * D652 — the cameras of `from` laid onto `plan`, shot by shot. A whole write comes back from the
 * writer with no cameras (they are not in its schema), so the route puts the operator's back.
 * Only shots still in `plan` get one; a shot with no camera in `from` keeps none.
 */
export function withCamerasFrom(plan: MultishotPlan, from: MultishotPlan | null): MultishotPlan {
  const cameras = beatCameras(from);
  if (Object.keys(cameras).length === 0) return plan;
  return {
    ...plan,
    beats: plan.beats.map((b) => (cameras[b.cutId] ? { ...b, camera: cameras[b.cutId] } : b)),
  };
}

/** D652 — the operator's camera for each shot, by cut id, for the writer's turn. */
export function beatCameras(plan: MultishotPlan | null): Record<string, string> {
  if (!plan) return {};
  return Object.fromEntries(
    plan.beats.filter((b) => isMultishotCamera(b.camera)).map((b) => [b.cutId, b.camera!]),
  );
}

/** D687 — shown on the prompt node and returned by the video request when the lines changed. */
export const PLAN_LINES_STALE_MESSAGE = "The lines changed in the script. Write the prompt again.";

/**
 * D687 — the plan was written for other words than the sequence has now. A plan without lines
 * (written before D687, or for a sequence with none) is never stale: it renders as before. A line
 * changed on the prompt node (`edited`) is this prompt's own and is not compared (D690).
 */
export function planLinesStale(plan: MultishotPlan, current: VoLine[] | undefined): boolean {
  if (!plan.lines?.length) return false;
  const now = (current ?? []).filter((l) => l.text.trim());
  const saidBy = (l: VoLine) => (l.speaker ?? "").trim() || "narrator";
  return now.length !== plan.lines.length || plan.lines.some((l, i) => !l.edited && (
    l.text !== now[i].text.trim() ||
    // D688 — a changed speaker too, on plans that recorded who each line was said by.
    (l.saidBy !== undefined && l.saidBy !== saidBy(now[i]))));
}

/**
 * D279 — does this plan cover this ladder, and does it carry beats the ladder no longer has?
 *
 * The ONE place that question is answered. Derived on every read, never stored, and **the plan is
 * never written from a Multishot-node edit**: the plan lives on a different node in its
 * `node_versions` row, so writing it from the node that owns the cuts would cross a boundary the
 * component does not own, and would trip `planIsDirty` into reporting unsaved edits the operator
 * never made.
 *
 * A BLANK beat counts as unwritten. `renderPlan` resolves a missing beat to `""` (see its
 * `byId.get(cut.id) ?? ""`), so an empty beat and an absent one are the same shipped artifact —
 * an empty shot, billed. A check that distinguished them would pass the case it exists to catch.
 *
 * `orphaned` is reported for DISPLAY and is never an error: `renderPlan` walks the cuts, so a beat
 * whose cut is gone is simply never rendered. This is deliberately narrower than re-running
 * `parsePlan`, which rejects the plan whole on an orphaned beat — that would invalidate a plan
 * that renders perfectly well just because the operator removed a shot.
 */
export function planCoverage(
  plan: MultishotPlan,
  cuts: MultishotCut[],
): { unwritten: string[]; orphaned: string[] } {
  const byId = new Map(plan.beats.map((b) => [b.cutId, b.text]));
  const cutIds = new Set(cuts.map((c) => c.id));
  return {
    // Cut order, not beat order: this drives "Shot 4 has no written prompt", and that number is
    // the cut's position on the ladder.
    unwritten: cuts.filter((c) => !(byId.get(c.id) ?? "").trim()).map((c) => c.id),
    orphaned: plan.beats.filter((b) => !cutIds.has(b.cutId)).map((b) => b.cutId),
  };
}

/**
 * A stored version's output, narrowed to something safe to render (D383). Returns null when the
 * output is not a plan object with a beats array; otherwise a copy whose `look` is a string and
 * whose beats are only the entries that are objects with a string `text` (and a cutId).
 */
export function asViewablePlan(output: unknown): MultishotPlan | null {
  if (!output || typeof output !== "object") return null;
  const p = output as Partial<MultishotPlan>;
  if (!Array.isArray(p.beats)) return null;
  const beats = (p.beats as unknown[]).filter(
    (b): b is MultishotPlan["beats"][number] =>
      !!b && typeof b === "object" && typeof (b as { text?: unknown }).text === "string",
  ).map((b, i) => ({ ...b, cutId: typeof b.cutId === "string" ? b.cutId : String(i) }));
  return { ...(p as MultishotPlan), look: typeof p.look === "string" ? p.look : "", beats };
}
