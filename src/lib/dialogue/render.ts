// D686 §7, §13; D687 — each shot's lines in fixed words, the same every time, in the forms that tested
// right (21–22 Dec 2026). Pictures are cited as stored chips (`@[Name](refId)`), which renderPlan
// numbers for the model with every other citation. Pure and browser-safe: the focus view shows it.
import type { PlacedLine, StoredLine, StoredPerson } from "./types";
import { cleanPortraitText } from "./portrait-text";

/** What opens a silent shot: request code finds it to add the avoid words and the timing. */
export const SILENT_SHOT_OPENING = "This is a silent shot:";
/** The same, in a model's short per-shot form (Kling: 512 characters a shot). */
export const SHORT_SILENT_SHOT_OPENING = "Silent shot:";
/** D687 — what a silent shot must not show, for the model's negative field or an "Avoid:" line. */
export const SILENT_SHOT_AVOID = "talking, speaking, lip sync, mouthing words, moving lips, open mouth, visible teeth, jaw movement";
export const isSilentShotPrompt = (prompt: string) => /\b(?:This is a silent shot|Silent shot):/.test(prompt);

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
}): string {
  const { beat, lines, short = false } = args;
  // D691 — looks and voices as words that sit inside a sentence, with nothing "unspecified" in them,
  // also for a plan saved before they were cleaned.
  const people = args.people.map((p) => ({ ...p, look: cleanPortraitText(p.look), voice: cleanPortraitText(p.voice) }));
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

  for (const s of speech) {
    const l = lines.find((x) => x.id === s.lineId);
    if (!l) continue;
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
      const listening = s.listeners.flatMap((x) => {
        const p = byHandle(x.who);
        if (!p || p.castId === speaker.castId) return [];
        const does = clause(x.does);
        return [`${cite(p, false)} listens${does ? `: ${does}` : ""}${/mouth/i.test(does) ? "" : ", mouth closed"}.`];
      });
      const others = (beat.people ?? [])
        .filter((id) => id !== speaker.castId && !s.listeners.some((x) => byHandle(x.who)?.castId === id))
        .flatMap((id) => (person(id) ? [person(id)!] : []));
      const quiet = short
        ? (others.length > 0 ? ["Everyone else stays silent, mouth closed."] : [])
        : others.map((p) => `${cite(p, false)} stays silent, mouth closed.`);
      parts.push([
        `${who} says on camera${target}${ref}${delivery}${inLanguage(l)}: ${quote} Only ${speaker.name}'s lips move.`,
        s.gesture.trim() ? `${speaker.name}'s gesture: ${clause(s.gesture)}.` : "",
        ...listening,
        ...quiet,
      ].filter(Boolean).join(" "));
      continue;
    }

    if (silent || (speaker && visible(speaker.castId))) {
      // Never a cast name or a voice reference: either would tie the voice to someone on screen.
      const voice = speaker?.voice ? ` (${clause(speaker.voice)})` : "";
      parts.push(`${silent ? "Then an" : "An"} unseen voice${voice}, not anyone in the picture, reads${delivery}${inLanguage(l)}: ${quote}` +
        (silent ? "" : " Nobody on screen mouths it."));
      continue;
    }

    // Nobody who says it is in the picture: a plain voiceover, in the speaker's own voice where sent.
    const ref = speaker && voiceRefs[speaker.castId]
      ? ` in the voice of @Audio ${voiceRefs[speaker.castId]}`
      : speaker?.voice ? ` (${clause(speaker.voice)})` : "";
    const who = l.narrator || !speaker ? "Voiceover" : `${speaker.name}'s voice`;
    parts.push(`${who}, off-screen${ref}${delivery}${inLanguage(l)}: ${quote}` + (onCamera ? " Nobody on screen mouths it." : " Nobody on screen speaks."));
  }
  return parts.join(" ");
}
