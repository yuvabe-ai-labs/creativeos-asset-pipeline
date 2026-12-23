// D686 §7, §13; D687 — each shot's lines in fixed words, the same every time, in the forms that tested
// right (21–22 Dec 2026). Pictures are cited as stored chips (`@[Name](refId)`), which renderPlan
// numbers for the model with every other citation. Pure and browser-safe: the focus view shows it.
import type { PlacedLine, StoredLine, StoredPerson } from "./types";
import { cleanPortraitText, voiceWithoutMood } from "./portrait-text";

/** What opens a silent shot: request code finds it to add the avoid words and the timing. */
export const SILENT_SHOT_OPENING = "This is a silent shot:";
/** The same, in a model's short per-shot form (Kling: 512 characters a shot). */
export const SHORT_SILENT_SHOT_OPENING = "Silent shot:";
/** D687 — what a silent shot must not show, for the model's negative field or an "Avoid:" line. */
export const SILENT_SHOT_AVOID = "talking, speaking, lip sync, mouthing words, moving lips, open mouth, visible teeth, jaw movement";
export const isSilentShotPrompt = (prompt: string) => /\b(?:This is a silent shot|Silent shot):/.test(prompt);
/** What opens a timed line ("3–5.5 s into the shot: "): request code finds it to leave out the
 *  "speaking starts within the first second" sentence, which would crowd the lines at the start. */
export const TIMED_LINE = /\d+(?:\.\d)?–\d+(?:\.\d)? s into the shot: /;
export const hasTimedLines = (prompt: string) => TIMED_LINE.test(prompt);

/** Words a second, and the pause around a line, used to give each line its time in a shot. */
const WORDS_PER_SECOND = 3;
const LINE_PAD = 0.5;
const half = (n: number) => Math.round(n * 2) / 2;
const secs = (n: number) => String(half(n));

/**
 * D692 — when each line is said in a shot of `seconds`: one slot per line, sized to its words and
 * spread over the shot, starting at `from` (after the first second in a silent shot). Squeezed to fit
 * when the words run long. The time after the last slot is returned as `rest`.
 */
export function lineSlots(texts: string[], seconds: number, from = 0.5): { slots: Array<[number, number]>; rest: number } {
  const need = texts.map((t) => t.trim().split(/\s+/).filter(Boolean).length / WORDS_PER_SECOND + LINE_PAD);
  const room = Math.max(seconds - from, 0.5);
  const total = need.reduce((a, b) => a + b, 0);
  const scale = total > room ? room / total : 1;
  // Spare time: up to half of it (at most 2 s) stays for the ending, the rest goes between the
  // lines, up to half a second each.
  const spare = Math.max(room - total, 0);
  const ending = Math.min(2, spare / 2);
  const gap = texts.length > 1 ? Math.min(0.5, (spare - ending) / (texts.length - 1)) : 0;
  let at = from;
  const slots = need.map((n) => {
    const start = at;
    at = start + n * scale;
    const slot: [number, number] = [half(start), Math.max(half(at), half(start) + 0.5)];
    at += gap;
    return slot;
  });
  return { slots, rest: seconds - (slots.at(-1)?.[1] ?? from) };
}

const words = (t: string) => t.toLowerCase().replace(/[’']/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * D692 — a beat's own text with any line it quotes taken out. The writer is told never to quote a
 * line, and code adds every line itself; a quoted copy had the line twice in the prompt. A quote that
 * is not one of the lines (a word on a sign) is kept.
 */
export function withoutQuotedLines(text: string, lineTexts: string[]): string {
  const said = lineTexts.map(words).filter(Boolean);
  const isLine = (q: string) => {
    const w = words(q);
    return w.length > 0 && said.some((l) => l === w || (w.split(" ").length >= 2 && (l.includes(w) || w.includes(l))));
  };
  return text
    .replace(/(\s*(?:,|:)?\s*(?:(?:and\s+)?(?:saying|says|asks|replies|answers|adds)\s*)?)(["“])([^"”]+)(["”])/g,
      (all, _lead, _o, q: string) => (isLine(q) ? (/[.!?]\s*$/.test(q) ? "." : "") : all))
    .replace(/\s+([.,!?])/g, "$1")
    .replace(/([.!?])[.,]+/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** A listener's reaction worth saying: a real action, not a look or a closed mouth (D692). */
function reaction(does: string): string {
  const parts = does.split(/,\s*/).map((p) => p.trim()).filter((p) =>
    p && !/\b(?:mouth|lips|jaw)\b/i.test(p) && !/^(?:listens|turns|looks|watches|faces|stays|keeps|waits)\b/i.test(p));
  return parts.join(", ").replace(/[.\s]+$/, "");
}

/** The beat fields the speech is built from (a MultishotBeat has them). */
export type SpokenBeat = { cutId: string; speech?: PlacedLine[]; people?: string[] | null };

const clause = (s: string) => s.trim().replace(/[.\s]+$/, "");
/** A delivery runs on inside the sentence ("reads, warm and personal:"), so it opens in lower case
 *  unless its first word is all capitals ("ASMR whisper"). */
const midSentence = (s: string) => clause(s).replace(/^([A-Z])(?=[a-z])/, (c) => c.toLowerCase());
const inLanguage = (l: StoredLine) => {
  const lang = l.language.trim();
  return lang && !/^(en|english)$/i.test(lang) ? ` in ${lang}` : "";
};

/**
 * One shot's speech. `voiceRefs` maps a cast id to its audio reference's number on Seedance (D687):
 * a speaker with one is said "in the voice of @Audio N"; every other speaker's voice is described.
 */
export function shotSpeech(args: {
  beat: SpokenBeat;
  prevBeat: SpokenBeat | null;
  lines: StoredLine[];
  people: StoredPerson[];
  voiceRefs?: Record<string, number>;
  /** For a model with a per-shot character limit: the same rules in fewer words. */
  short?: boolean;
  /** The shot's length. With it, a shot of two or more lines says when each is said (D692). */
  seconds?: number;
}): string {
  const { beat, lines, short = false } = args;
  // D691 — looks and voices as words that sit inside a sentence, with nothing "unspecified" in them,
  // also for a plan saved before they were cleaned.
  // D692 — a voice says how someone sounds, never their mood: that is the line's delivery.
  const people = args.people.map((p) => ({ ...p, look: cleanPortraitText(p.look), voice: voiceWithoutMood(cleanPortraitText(p.voice)) }));
  const voiceRefs = args.voiceRefs ?? {};
  const speech = beat.speech ?? [];
  const parts: string[] = [];
  const named = new Set<string>();
  const voiced = new Set<string>();
  const person = (castId: string | null) => (castId ? people.find((p) => p.castId === castId) ?? null : null);
  const byHandle = (handle: string) => people.find((p) => p.handle === handle) ?? null;
  // A person's picture and look the first time this shot names them, their voice the first time they
  // speak in it (when no reference carries it); their name alone after that.
  const cite = (p: StoredPerson, withVoice: boolean) => {
    const sayVoice = withVoice && !voiceRefs[p.castId] && Boolean(p.voice) && !voiced.has(p.castId);
    if (sayVoice) voiced.add(p.castId);
    const voice = sayVoice ? `voice: ${clause(p.voice)}` : "";
    if (named.has(p.castId)) return voice ? `${p.name} (${voice})` : p.name;
    named.add(p.castId);
    return citeFirst(p, voice);
  };
  const citeFirst = (p: StoredPerson, voice: string) => {
    const pic = p.refId ? `@[${p.name}](${p.refId})` : "";
    const inner = [[pic, p.look].filter(Boolean).join(", "), voice].filter(Boolean).join("; ");
    return inner ? `${p.name} (${inner})` : p.name;
  };
  const brief = (p: StoredPerson) => {
    named.add(p.castId);
    return p.refId ? `${p.name} (@[${p.name}](${p.refId}))` : p.name;
  };
  // Unknown (null/absent) means the script does not say: someone may be on screen.
  const visible = (castId: string | null) => !castId || beat.people == null || beat.people.includes(castId);
  const someoneVisible = beat.people == null || beat.people.length > 0;

  if (args.prevBeat?.speech?.some((s) => s.runsInto === beat.cutId)) {
    parts.push("The last line goes on over this shot, heard and not seen: nobody on screen speaks or moves their lips.");
  }
  if (speech.length === 0) return parts.join(" ");

  const onCamera = speech.some((s) => s.onScreen);
  const silent = !onCamera && someoneVisible;
  if (silent && short) {
    parts.push(`${SHORT_SILENT_SHOT_OPENING} nobody on screen talks or mouths words; lips and jaw stay closed throughout. ` +
      "The voice is laid over the picture and nobody reacts to it. No voice in the first second.");
  } else if (silent) {
    parts.push(`${SILENT_SHOT_OPENING} nobody in the picture talks, and nobody mouths, whispers or lip-syncs any word. ` +
      "From the first frame to the last, everyone on screen keeps their lips closed and their jaw still. " +
      "The voice is a separate studio recording laid over the finished picture; the people cannot hear it and do not react to it, at the first word or at any later word. " +
      "The first second has no voice.");
  }

  // D692 — when each line is said, in a shot of two or more lines, and how the shot ends. Without it
  // a model crowded the lines at the start, then said the last one again to fill the time.
  const said = speech.flatMap((s) => {
    const l = lines.find((x) => x.id === s.lineId);
    return l ? [{ s, l }] : [];
  });
  const timed = args.seconds && said.length >= 2 ? lineSlots(said.map((x) => x.l.text), args.seconds, silent ? 1 : 0.5) : null;
  const reacted = new Set<string>();
  let someoneListens = false;

  for (const [i, { s, l }] of said.entries()) {
    const when = timed ? `${secs(timed.slots[i][0])}–${secs(timed.slots[i][1])} s into the shot: ` : "";
    const speaker = person(l.castId);
    const delivery = s.delivery.trim() ? `, ${midSentence(s.delivery)}` : "";
    const quote = `"${l.text}"`;

    if (s.onScreen && speaker) {
      const to = byHandle(s.to);
      // In the short form the person spoken to is named with their picture only (the picture carries
      // the look), so a two-person line still fits a 512-character shot.
      // Someone the script keeps out of this shot is named without their picture, which would bring
      // them into it.
      const target = s.to === "camera" ? " straight to the camera"
        : to && !visible(to.castId) ? ` to ${to.name}, who is out of frame`
        : to ? ` to ${short && !named.has(to.castId) ? brief(to) : cite(to, false)}` : "";
      const who = cite(speaker, true);
      const ref = voiceRefs[speaker.castId] ? `, in the voice of @Audio ${voiceRefs[speaker.castId]}` : "";
      // D692 — a listener gets at most one small reaction in the shot, and only a real action: a
      // closed mouth or a turn on every line played as frozen smiles and the whole group turning at once.
      const reactions = short ? [] : s.listeners.flatMap((x) => {
        const p = byHandle(x.who);
        if (!p || p.castId === speaker.castId || reacted.has(p.castId)) return [];
        const does = reaction(x.does);
        if (!does) return [];
        reacted.add(p.castId);
        return [`${cite(p, false)} ${midSentence(does)}.`];
      });
      if (s.listeners.length > 0 || (beat.people ?? []).some((id) => id !== speaker.castId)) someoneListens = true;
      parts.push([
        `${when}${who} says on camera${target}${ref}${delivery}${inLanguage(l)}: ${quote} Only ${speaker.name}'s lips move.`,
        s.gesture.trim() ? `${speaker.name}'s gesture: ${clause(s.gesture)}.` : "",
        ...reactions,
      ].filter(Boolean).join(" "));
      continue;
    }

    if (silent || (speaker && visible(speaker.castId))) {
      // Never a cast name or a voice reference: either would tie the voice to someone on screen.
      const voice = speaker?.voice ? ` (${clause(speaker.voice)})` : "";
      parts.push(`${when}${silent ? "Then an" : "An"} unseen voice${voice}, not anyone in the picture, reads${delivery}${inLanguage(l)}: ${quote}` +
        (silent ? "" : " Nobody on screen mouths it."));
      continue;
    }

    // Nobody who says it is in the picture: a plain voiceover, in the speaker's own voice where sent.
    const ref = speaker && voiceRefs[speaker.castId]
      ? ` in the voice of @Audio ${voiceRefs[speaker.castId]}`
      : speaker?.voice ? ` (${clause(speaker.voice)})` : "";
    const who = l.narrator || !speaker ? "Voiceover" : `${speaker.name}'s voice`;
    parts.push(`${when}${who}, off-screen${ref}${delivery}${inLanguage(l)}: ${quote}` + (onCamera ? " Nobody on screen mouths it." : " Nobody on screen speaks."));
  }
  if (someoneListens) {
    // Everyone else in the shot is named once, with their picture, so they are still sent and seen.
    const unnamed = (beat.people ?? []).flatMap((id) => {
      const p = person(id);
      return p && !named.has(p.castId) ? [short ? brief(p) : cite(p, false)] : [];
    });
    if (unnamed.length > 0) parts.push(`Also in the shot: ${unnamed.join(", ")}.`);
    // D692 — movement is the default: everyone moves as people do while talking. Only the mouths are
    // held to the lines.
    parts.push(short
      ? "Everyone moves naturally; while one speaks, the others stay quiet and react."
      : "Everyone moves naturally throughout, shifting, gesturing and turning to whoever is talking; while one person speaks, the others are quiet and react (a glance, a smile, a nod).");
  }
  if (timed && onCamera && timed.rest >= 1 && args.seconds) {
    const end = timed.slots.at(-1)![1];
    parts.push(`${secs(end)}–${secs(args.seconds)} s into the shot: no more words; they carry on naturally without speaking (a laugh, a shrug, a step away).`);
  }
  return parts.join(" ");
}
