import type { Script, ScriptDoc } from "../schema";
import { formatSeconds, totalSeconds } from "../timeline";
import { reelLabel, shotSummary } from "../utils";
import { SCRIPT_TYPE_LABEL } from "../script-types";
import { openItemsLine } from "./brief";
import { IMPORT_REPLY_PREFIX, MAX_MESSAGE_CHARS, NARRATOR } from "./constants";
import { toScriptDoc } from "./draft";
import { fitSpeakingLengthsReport, speakingSeconds } from "./speaking-length";
import { formatFor } from "./formats";
import { fillToFinal } from "./fill-to-final";
import { stripFormatting, unmatchedShots } from "./import-check";
import type { ImportOutput } from "./output";
import { nextReelNumber } from "./prompt-context";
import type { CopilotAvatar, ScriptNotes } from "./schema";

// Paste-a-script spec §2–§5 — the model's reading of a pasted script becomes a script, its notes and
// the reply. The rule: what the paste has is used exactly; what it lacks is guessed and asked about.
// Plain code over the model's answer, so each promise is checked here rather than trusted.

/** The cheap gate before the quick model is asked (§5.2): a whole script is long and has many lines.
 *  Short messages, every chip among them, never pay for the check. */
export function mightBeScript(text: string): boolean {
  return text.length > MAX_MESSAGE_CHARS || (text.length >= 400 && text.split("\n").filter((l) => l.trim()).length >= 6);
}

/** A shot the paste gives no timing for: as long as its VO takes to say (D642), up to 10 seconds; 3
 *  for a shot with no VO. */
export function estimateLength(vo: string): number {
  // D642 — the same rule a timed shot is held to, so an estimate is never lengthened again.
  return vo.trim() ? speakingSeconds(vo) : 3;
}

/** §5.3 — the pasted number, unless another of the client's scripts has it; then the next free one.
 *  This script's own number never counts as taken, so re-pasting a reel over itself keeps it. */
export function resolveReelNumber(pasted: number | null, library: Script[], scriptId: string, fallback: number | null): { reelNumber: number; taken: number | null } {
  const others = library.filter((s) => s.id !== scriptId);
  if (pasted !== null && pasted > 0) {
    const taken = others.some((s) => s.doc.header.reelNumber === pasted);
    return taken ? { reelNumber: nextReelNumber(others), taken: pasted } : { reelNumber: pasted, taken: null };
  }
  return { reelNumber: fallback ?? nextReelNumber(others), taken: null };
}

export function importSummary(doc: ScriptDoc): string {
  return [reelLabel(doc.header.reelNumber), shotSummary(doc)].filter(Boolean).join(" · ");
}

/** "S3", "S3 and S7", "S3, S5 and S7". */
function listOf(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** Only formatting is removed (§4.1): markdown escapes and bold markers the model left in. */
function clean(out: ImportOutput): ImportOutput {
  const c = (s: string) => stripFormatting(s).trim();
  const h = out.header;
  return {
    ...out,
    header: {
      title: c(h.title), format: c(h.format), region: c(h.region), postDate: c(h.postDate),
      theme: c(h.theme), aspect: c(h.aspect), targetLength: c(h.targetLength), production: c(h.production),
    },
    context: {
      purpose: c(out.context.purpose), settingAndCamera: c(out.context.settingAndCamera),
      disclaimers: c(out.context.disclaimers), watchOuts: out.context.watchOuts.map(c).filter(Boolean),
      howItsMade: c(out.context.howItsMade ?? ""),
    },
    cast: out.cast.map((m) => ({ ...m, name: c(m.name), description: c(m.description) })),
    shots: out.shots.map((s) => ({ ...s, beat: c(s.beat), visual: c(s.visual), vo: c(s.vo), onScreenText: c(s.onScreenText) })),
    kept: out.kept.map((k) => ({ name: k.name.trim(), text: c(k.text) })).filter((k) => k.text),
  };
}

type Cut = { label: string; path: string; text: string };

/** Fields the script holds only up to a limit (draft.ts cuts them). Any whose saved text is shorter
 *  than the pasted text lost its end: named here so its full text can be kept in the notes. A saved
 *  empty field is the carry rule's, not a cut. */
function cutFields(out: ImportOutput, cast: ImportOutput["cast"], shots: ImportOutput["shots"], doc: ScriptDoc): Cut[] {
  const found: Cut[] = [];
  const check = (label: string, path: string, source: string, saved: string) => {
    if (saved !== "" && saved.length < source.length) found.push({ label, path, text: source });
  };
  const h = out.header;
  const headerLabel: Record<keyof typeof h, string> = {
    title: "title", format: "format", region: "region", postDate: "post date", theme: "theme",
    aspect: "aspect", targetLength: "target length", production: "production",
  };
  for (const k of Object.keys(headerLabel) as (keyof typeof h)[]) check(headerLabel[k], `header.${k}`, h[k], doc.header[k]);
  check("purpose", "context.purpose", out.context.purpose, doc.context.purpose);
  check("setting and camera", "context.settingAndCamera", out.context.settingAndCamera, doc.context.settingAndCamera);
  check("disclaimers", "context.disclaimers", out.context.disclaimers, doc.context.disclaimers);
  out.context.watchOuts.forEach((w, i) => check(`watch-out ${i + 1}`, `context.watchOuts.${i}`, w, doc.context.watchOuts[i] ?? ""));
  cast.forEach((m, i) => {
    const saved = doc.cast[i];
    check(`cast ${i + 1} name`, `cast.${saved.id}.name`, m.name, saved.name);
    check(`${saved.name} description`, `cast.${saved.id}.description`, m.description, saved.description);
  });
  shots.forEach((sh, i) => {
    const saved = doc.shots[i];
    check(`S${i + 1} visual`, `shots.${saved.id}.visual`, sh.visual, saved.visual);
    check(`S${i + 1} VO`, `shots.${saved.id}.vo`, sh.vo, saved.vo);
    check(`S${i + 1} on-screen text`, `shots.${saved.id}.onScreenText`, sh.onScreenText, saved.onScreenText);
  });
  return found;
}

export type ImportResult = { doc: ScriptDoc; notes: ScriptNotes; reply: string };

const NOTES_BRIEF_MAX = 8000;

type Guess = { text: string; paths: string[] };

export function buildImport(
  raw: ImportOutput,
  opts: { paste: string; reelNumber: number; takenReel: number | null; avatars: CopilotAvatar[] },
): ImportResult | { error: string } {
  if (!raw.readable) return { error: raw.problem.trim() || "I couldn't find a series of shots or scenes in it." };
  if (raw.shots.length === 0) return { error: "I couldn't find a series of shots or scenes in it." };
  const out = clean(raw);

  // §4.3 — no timing: estimated from the VO. The model returns 0 where the paste has none.
  const untimed = out.shots.flatMap((s, i) => (s.lengthSeconds > 0 ? [] : [i]));
  const shots = out.shots.map((s, i) => (untimed.includes(i) ? { ...s, lengthSeconds: estimateLength(s.vo) } : s));
  // §4.3 — nobody named on screen: a Narrator leads.
  const leadGuessed = out.guessed.lead || out.cast.length === 0;
  const cast = out.cast.length > 0
    ? out.cast.map((m) => ({ ...m, avatarId: null }))
    : [{ key: "narrator", name: NARRATOR, description: "", avatarId: null, isLead: true }];

  let doc: ScriptDoc;
  try {
    // No avatar ids are passed: an import never links an avatar (§4.3, §6).
    doc = toScriptDoc(
      { header: out.header, context: out.context, cast, shots, products: out.products, locations: out.locations, summary: out.summary },
      { reelNumber: opts.reelNumber, avatarIds: new Set(), scriptType: out.scriptType === "none" ? null : out.scriptType },
    );
  } catch (e) {
    return { error: e instanceof Error ? e.message : "The script didn't hold together." };
  }

  const shotName = (i: number) => `S${i + 1}`;
  const guesses: Guess[] = [];
  const questions: string[] = [];
  // D642 — a pasted timing too short to say its line is lengthened, and said so: Reel 45's outro
  // came pasted as 3 s for a 10-word line and was cut off.
  const fitted = fitSpeakingLengthsReport(doc);
  doc = fitted.doc;
  const tooShort = fitted.raised.filter((id) => !untimed.includes(doc.shots.findIndex((s) => s.id === id)));

  if (untimed.length > 0) {
    const paths = untimed.map((i) => `shots.${doc.shots[i].id}.lengthSeconds`);
    if (untimed.length === doc.shots.length) {
      const total = formatSeconds(totalSeconds(doc.shots));
      guesses.push({ text: `Shot lengths were estimated from the VO (about ${total} s in all).`, paths });
      questions.push(`Keep the timings I estimated? There were none in the paste, so I worked them out from the VO (about ${total} s). Or give me the real ones.`);
    } else {
      const names = listOf(untimed.map(shotName));
      guesses.push({ text: `${names} had no timing, so ${untimed.length === 1 ? "its length was" : "their lengths were"} estimated from the VO.`, paths });
      questions.push(`Keep the timings I estimated for ${names}? The paste had none for ${untimed.length === 1 ? "it" : "them"}. Or give me the real ones.`);
    }
  }
  if (out.guessed.beats) {
    const beats = [...new Set(doc.shots.map((s) => s.beat).filter(Boolean))];
    guesses.push({ text: "The beat labels were added by the copilot.", paths: doc.shots.map((s) => `shots.${s.id}.beat`) });
    questions.push(`Are the beat labels right? The paste had none, so I labelled the shots ${listOf(beats)}.`);
  }
  // D623 — a type read from how the reel is made, not named by the paste, is used and asked about.
  if (doc.scriptType && out.guessed.scriptType) {
    const label = SCRIPT_TYPE_LABEL[doc.scriptType];
    guesses.push({ text: `This reads as a ${label.toLowerCase()} reel, so its shots will be written that way. Is that right?`, paths: ["scriptType"] });
    // The paste's own format word is kept as written; when it names another format, say why it was set anyway.
    const named = formatFor(doc.header.format);
    const lead = doc.cast.find((c) => c.isLead)?.name ?? "one person";
    const why = named && named.scriptType !== doc.scriptType
      ? `The paste calls it "${doc.header.format}", but ${lead} speaks to camera for the brand in most shots, so I've set it as ${label}.`
      : `It reads like one, so I've set it as ${label}.`;
    questions.push(`Is this a ${label.toLowerCase()} reel? ${why} If it isn't, say so and I'll clear it.`);
  }
  const lead = doc.cast.find((c) => c.isLead)!;
  if (leadGuessed) {
    guesses.push({ text: `Nobody was named on screen, so the lead is ${lead.name}.`, paths: [`cast.${lead.id}.name`, `cast.${lead.id}.description`] });
    questions.push(`Who is on screen? Nobody was named, so I made the lead ${lead.name}.`);
  } else if (opts.avatars.length > 0) {
    // §4.3 — never linked here: the chips under the reply ask (suggestions.ts).
    const names = [lead, ...doc.cast.filter((c) => !c.isLead)].map((c) => c.name);
    questions.push(names.length === 1
      ? `Who plays ${names[0]}? Pick an avatar below, or keep ${names[0]} in words for now.`
      : `Who plays ${listOf(names)}? Pick an avatar below for ${names[0]} first, or keep them in words for now.`);
  }
  // D447 — products and places read from the paste are guesses until the person checks them, and
  // they need pictures the paste cannot give.
  const assetNames = [...doc.products.map((p) => p.name), ...doc.locations.map((l) => l.name)];
  if (assetNames.length > 0) {
    guesses.push({ text: `The products and locations were read from the paste: ${assetNames.join(", ")}. Check them, and add their pictures.`, paths: [] });
  }
  // Long fields: the script holds a limit, so the full text goes to the notes and the reply says so.
  const cuts = cutFields(out, cast, shots, doc);
  // §4.4 — lines the reading changed are named, and listed to check in one open item.
  const mismatches = unmatchedShots(doc, opts.paste);
  if (mismatches.length === 1) {
    const m = mismatches[0];
    const what = m.fields.map((f) => (f === "vo" ? "VO" : "on-screen text")).join(" and ");
    guesses.push({ text: `${shotName(m.index)}'s ${what} doesn't match the pasted script word for word. Check it against the paste.`, paths: m.fields.map((f) => `shots.${m.shotId}.${f}`) });
  } else if (mismatches.length > 1) {
    guesses.push({
      text: `${listOf(mismatches.map((m) => shotName(m.index)))} don't match the pasted script word for word. Check them against the paste.`,
      paths: mismatches.flatMap((m) => m.fields.map((f) => `shots.${m.shotId}.${f}`)),
    });
  }

  // Kept text is never cut silently: past the notes limit the reply says so and an open item remains.
  if (cuts.length > 0) {
    guesses.push({ text: "Some fields were too long for the script and were cut; the full text is in the notes.", paths: cuts.map((c) => c.path) });
  }
  const keptTexts = [...out.kept.map((k) => k.text), ...cuts.map((c) => `Full ${c.label}: ${c.text}`)];
  const keptText = keptTexts.length > 0 ? `From the pasted script:\n\n${keptTexts.join("\n\n")}` : "";
  const keptCut = keptText.length > NOTES_BRIEF_MAX;
  if (keptCut) guesses.push({ text: "Some of the kept text didn't fit in the notes. Copy the rest from the paste.", paths: [] });
  // D642 — after the paste's own checks: the shots made longer so their lines can be said.
  if (tooShort.length > 0) {
    const names = listOf(tooShort.map((id) => shotName(doc.shots.findIndex((s) => s.id === id))));
    guesses.push({ text: `${names} ${tooShort.length === 1 ? "was" : "were"} too short to say ${tooShort.length === 1 ? "its line" : "their lines"}, so ${tooShort.length === 1 ? "it was" : "they were"} lengthened.`, paths: tooShort.map((id) => `shots.${id}.lengthSeconds`) });
  }

  const notes: ScriptNotes = {
    brief: keptText.slice(0, NOTES_BRIEF_MAX),
    confirmations: guesses.slice(0, 20).map((g, i) => ({ id: `g${i + 1}`, text: g.text.slice(0, 500), confirmed: false, ...(g.paths.length > 0 ? { paths: g.paths } : {}) })),
  };

  const head = [`${IMPORT_REPLY_PREFIX}${importSummary(doc)}.`];
  if (opts.takenReel !== null) head.push(`${reelLabel(opts.takenReel)} is taken, so this is ${reelLabel(doc.header.reelNumber)}.`);
  if (out.kept.length > 0) head.push(`Kept in the notes, word for word: ${listOf(out.kept.map((k) => k.name || "a note"))}.`);
  if (cuts.length > 0) head.push(`${listOf(cuts.map((c) => c.label))} ran past what the script holds, so the full text is in the notes.`);
  if (keptCut) head.push("The notes hold 8,000 characters, so the end of what I kept was cut; the rest is still in your paste.");
  if (mismatches.length > 0) {
    const one = mismatches.length === 1;
    head.push(`${listOf(mismatches.map((m) => shotName(m.index)))} ${one ? "doesn't" : "don't"} match the paste word for word, so ${one ? "it's" : "they're"} listed to check.`);
  }
  const reply = [head.join(" "), ...questions, openItemsLine(fillToFinal(doc, notes))].join("\n\n");
  return { doc, notes, reply };
}
