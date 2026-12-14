import type { ScriptDoc } from "../schema";
import { totalSeconds } from "../timeline";
import { groupByBeat, timeShots } from "../timeline";
import { HEADER_LABEL } from "./fields";
import { liveScriptType } from "../script-types";
import type { OpenItem, ScriptNotes } from "./schema";

// Spec 2 §8 — "Final means ready for the client to read." Everything still standing between the
// script and Final, in reading order. A plain check of the script and its notes, not a model call
// (formats model §3.3). Rules held in the KB as text are not checked here (spec 2 §8).

/** Square brackets mark a placeholder only the person can fill (the copilot is told so). */
export const PLACEHOLDER_RE = /\[[^\]\n]{2,160}\]/;

export function findPlaceholder(text: string): string | null {
  return text.match(PLACEHOLDER_RE)?.[0] ?? null;
}

/** Every distinct placeholder in the texts, in reading order. */
export function findPlaceholders(...texts: string[]): string[] {
  const all = texts.flatMap((t) => t.match(new RegExp(PLACEHOLDER_RE.source, "g")) ?? []);
  return [...new Set(all)];
}

const listOf = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** The header line every outline has. Theme is left out on purpose: the outlines' header line has
 *  no theme slot, and seeded Reel 06 has none. */
const HEADER_FIELDS = ["title", "format", "region", "postDate", "aspect", "targetLength", "production"] as const;

/** The seconds a target length names ("35 seconds", "45 to 55 sec", "0:30"); null when it names none. */
export function targetRange(text: string): { min: number; max: number } | null {
  const clock = text.match(/(\d+):(\d{2})/);
  if (clock) { const s = Number(clock[1]) * 60 + Number(clock[2]); return { min: s, max: s }; }
  const nums = (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).filter((n) => n > 0);
  if (nums.length === 0) return null;
  return { min: Math.min(...nums), max: Math.max(...nums) };
}

/** The open item for an empty post date: the one question whose answers offer dates (answer-groups.ts, D612, D613). */
export const POST_DATE_ITEM_ID = "header.postDate";

export function fillToFinal(doc: ScriptDoc | null, notes: ScriptNotes): OpenItem[] {
  if (!doc) return [{ id: "draft", label: "First draft", question: "Finish the brief and I'll write the first draft.", path: null }];
  const items: OpenItem[] = [];
  const add = (id: string, label: string, question: string, path: string | null = id) => items.push({ id, label, question, path });
  const placeholder = (path: string, where: string, text: string) => {
    const found = findPlaceholder(text);
    if (found) add(`placeholder.${path}`, `${where}: placeholder`, `Replace ${found} in ${where}.`, path);
  };

  for (const field of HEADER_FIELDS) {
    const label = HEADER_LABEL[field];
    if (!doc.header[field].trim()) add(`header.${field}`, label, `What's the ${label.toLowerCase()} for this reel?`);
    else placeholder(`header.${field}`, label, doc.header[field]);
  }
  // The theme may be empty, but never a placeholder: nothing in brackets reaches the client (spec 2 §12).
  placeholder("header.theme", HEADER_LABEL.theme, doc.header.theme);

  const context = [
    ["purpose", "Purpose", "What is this reel for? I can propose a Purpose line."],
    ["settingAndCamera", "Setting and camera", "Where is it set, and how is it shot? I can propose this from the lead's home and kit."],
    ["disclaimers", "Disclaimers", "Which disclaimers apply? If none does, the script should say so."],
  ] as const;
  for (const [field, label, question] of context) {
    if (!doc.context[field].trim()) add(`context.${field}`, label, question);
    else placeholder(`context.${field}`, label, doc.context[field]);
  }
  if (doc.context.watchOuts.length === 0) add("context.watchOuts", "Watch-outs", "What should the team watch out for on this reel?", null);
  doc.context.watchOuts.forEach((w, i) => placeholder(`context.watchOuts.${i}`, `Watch-out ${i + 1}`, w));

  // D623 — a Founder-led lead's manner is what the writer acts in every speaking shot; the copilot
  // writes it only from a source, so an empty one is asked for rather than guessed.
  const founderLead = liveScriptType(doc.scriptType) === "founder-led" ? doc.cast.find((c) => c.isLead) : undefined;
  if (founderLead && !founderLead.manner?.trim()) {
    add(`cast.${founderLead.id}.manner`, `Character: ${founderLead.name}`, `How does ${founderLead.name} come across on camera: sitting or standing, their gestures, how they speak?`);
  }

  for (const c of doc.cast) {
    placeholder(`cast.${c.id}.name`, `Character: ${c.name}`, c.name);
    if (!c.description.trim()) add(`cast.${c.id}.description`, `Character: ${c.name}`, `Describe ${c.name}: age, place, clothing, voice.`);
    else placeholder(`cast.${c.id}.description`, `Character: ${c.name}`, c.description);
  }

  const firstOfBeat = new Set(groupByBeat(timeShots(doc.shots)).map((g) => g.shots[0].shot.id));
  doc.shots.forEach((s, i) => {
    const where = `${s.beat.trim() || "The shot"} (S${i + 1})`;
    if (!s.beat.trim()) add(`shots.${s.id}.beat`, `S${i + 1}: beat`, `Which beat is S${i + 1}?`);
    else placeholder(`shots.${s.id}.beat`, `S${i + 1}: beat`, s.beat);
    if (!s.visual.trim()) add(`shots.${s.id}.visual`, `S${i + 1}: visual`, `What do we see in S${i + 1}?`);
    if (firstOfBeat.has(s.id)) {
      if (!s.vo.trim()) add(`shots.${s.id}.vo`, `${where}: VO line`, `What's the VO line for ${where}?`);
      if (!s.onScreenText.trim()) add(`shots.${s.id}.onScreenText`, `${where}: on-screen text`, `What's the on-screen card for ${where}?`);
    }
    // One item per shot naming every placeholder in it: a card that repeats the VO line listed the
    // same one twice, and only the first of several in a line was named (D623 test, Reel 41).
    const fields = [["visual", s.visual], ["vo", s.vo], ["onScreenText", s.onScreenText]] as const;
    const found = findPlaceholders(...fields.map(([, t]) => t));
    const first = fields.find(([, t]) => findPlaceholder(t));
    if (first && found.length) add(`placeholder.shots.${s.id}.${first[0]}`, `${where}: placeholder`, `Replace ${listOf(found)} in ${where}.`, `shots.${s.id}.${first[0]}`);
  });

  // D623 — shots that run well past or short of the target are named, so the target is never
  // quietly changed to fit them.
  const range = targetRange(doc.header.targetLength);
  const total = Math.round(totalSeconds(doc.shots));
  if (range && (total > range.max * 1.1 || total < range.min * 0.9)) {
    add("length", "Length", `The shots add up to ${total} s; the target is ${doc.header.targetLength.trim()}. Trim or add shots, or change the target.`, "header.targetLength");
  }

  for (const c of notes.confirmations) {
    if (!c.confirmed) add(`confirm.${c.id}`, "To confirm", `Confirm: ${c.text}`, `notes.confirm.${c.id}`);
  }
  return items;
}
