// D621 — the story around a Multishot node's shots, so the writer knows who a shot follows. A shot
// lifted out of a script often says "He holds the phone" with the name two shots back: alone, the
// writer took "he" for the vendor the shot names. It gets the reel's purpose, the script shots just
// before, and, when the script says it, who is on screen in each shot and who the lead is.
import { shotLabel } from "@/lib/scripts/storyboard";
import { founderLedEnabled, liveScriptType, SCRIPT_TYPE_LABEL, type ScriptType } from "@/lib/scripts/script-types";
import { REEL_TYPE_LAYERS } from "@/prompts/reel-type-layers";
import type { ScriptPeople } from "@/lib/db/scripts";
import type { VoLine } from "./reel-script";

/** How many script shots before this sequence are shown for context. */
const SHOTS_BEFORE = 2;

export type MultishotStory = {
  /** The reel's purpose, from the script. Empty when it has none. */
  purpose: string;
  /** The script shots just before this sequence's first one, oldest first. */
  before: Array<{ label: string; text: string }>;
  /** Who is on screen in each cut, by cut id, as the script says: names, the lead marked. */
  onScreen: Record<string, string[]>;
  /** D622 — the script shot each cut came from ("S2"), by cut id, so a picture made from that
   *  shot's storyboard panel can be matched to it. */
  labels?: Record<string, string>;
  /** D623 — the script's type, when it has one: the writer gets that type's rules. */
  scriptType?: ScriptType | null;
  /** D623 — how the people in these shots come across, as the script says ("" manners left out). */
  manners?: Array<{ name: string; manner: string }>;
  /** D629 — the script's cast names, so a line's speaker can be told apart from someone unnamed. */
  castNames?: string[];
  /** D634 — how the reel's food is made, and the products' size and look, as the script says. */
  howItsMade?: string;
  productDetails?: Array<{ name: string; size: string; looks: string }>;
};

export const EMPTY_STORY: MultishotStory = { purpose: "", before: [], onScreen: {} };

export function storyForCuts(args: {
  cutIds: string[];
  /** The script shot each cut came from, by position (the Multishot node's `seededFrom.shotIndexes`). */
  shotIndexes: number[];
  /** The canvas Script node's parsed shots, in order. */
  scriptShots: Array<{ label: string; text: string }>;
  purpose: string;
  /** The script's cast and on-screen lists, when the canvas Script node came from a saved script. */
  people: ScriptPeople | null;
}): MultishotStory {
  const valid = args.shotIndexes.filter((i) => Number.isInteger(i) && i >= 0 && i < args.scriptShots.length);
  const first = valid.length ? Math.min(...valid) : -1;
  const before = first > 0 ? args.scriptShots.slice(Math.max(0, first - SHOTS_BEFORE), first) : [];

  const labels: Record<string, string> = {};
  args.cutIds.forEach((cutId, k) => {
    const index = args.shotIndexes[k];
    const shot = Number.isInteger(index) ? args.scriptShots[index] : undefined;
    if (shot) labels[cutId] = shot.label;
  });

  const onScreen: Record<string, string[]> = {};
  const shownIds = new Set<string>();
  if (args.people && args.people.cast.length > 0) {
    const castById = new Map(args.people.cast.map((c) => [c.id, c]));
    args.cutIds.forEach((cutId, k) => {
      const index = args.shotIndexes[k];
      const shot = Number.isInteger(index) ? args.scriptShots[index] : undefined;
      if (!shot) return;
      // The saved script's shots are S1, S2… in order; the canvas shot keeps its label.
      const docIndex = args.people!.onScreen.findIndex((_, i) => shotLabel(i) === shot.label);
      const ids = docIndex >= 0 ? args.people!.onScreen[docIndex] : undefined;
      if (!ids) return;
      ids.forEach((id) => shownIds.add(id));
      onScreen[cutId] = ids.flatMap((id) => {
        const c = castById.get(id);
        return c ? [c.isLead ? `${c.name} (the lead)` : c.name] : [];
      });
    });
  }
  return {
    purpose: args.purpose.trim(), before, onScreen, labels,
    // D643 — the type's rules and the manners only while founder-led is switched on.
    scriptType: liveScriptType(args.people?.scriptType),
    manners: founderLedEnabled() ? mannersFor(args.people, shownIds) : [],
    castNames: args.people?.cast.map((c) => c.name) ?? [],
    howItsMade: args.people?.howItsMade ?? "",
    productDetails: (args.people?.products ?? []).filter((p) => p.size || p.looks),
  };
}

/** D623 — the manners of the people on screen in these shots; the lead's when the script does not
 *  say who is on screen. Only people whose manner the script gives. */
function mannersFor(people: ScriptPeople | null, shownIds: Set<string>): Array<{ name: string; manner: string }> {
  if (!people) return [];
  const who = shownIds.size > 0 ? people.cast.filter((c) => shownIds.has(c.id)) : people.cast.filter((c) => c.isLead);
  return who.filter((c) => c.manner.trim()).map((c) => ({ name: c.name, manner: c.manner.trim() }));
}

/** D623 — the reel type's rules and the people's manners, for the user turn. Empty for a script with
 *  no type and no manners. */
export function reelTypeBlock(story: MultishotStory): string {
  const parts: string[] = [];
  if (story.scriptType) {
    parts.push(`This reel is ${SCRIPT_TYPE_LABEL[story.scriptType]}. Its rules, for every shot they fit (below the direction and the shot text):\n${REEL_TYPE_LAYERS[story.scriptType]}`);
  }
  if (story.manners?.length) {
    parts.push(`How they come across on camera (act it in the beats they are in; never describe their looks):\n${story.manners.map((m) => `- ${m.name}: ${m.manner}`).join("\n")}`);
  }
  return parts.join("\n\n");
}

/** D634 — how the reel's food is made and what its products look like, for the user turn. Empty
 *  when the script says neither. */
export function foodBlock(story: MultishotStory): string {
  const parts: string[] = [];
  if (story.howItsMade?.trim()) parts.push(`How it's made (the script's own; follow it wherever a beat shows the food):\n${story.howItsMade.trim()}`);
  const products = (story.productDetails ?? []).map((p) =>
    `- ${p.name}: ${[p.size ? `size ${p.size}` : "", p.looks ? `inside, ${p.looks}` : ""].filter(Boolean).join("; ")}`);
  if (products.length) parts.push(`The products as they really are:\n${products.join("\n")}`);
  return parts.join("\n\n");
}

/** The user-turn block that tells the writer whose story this is. Empty when there is nothing to say. */
export function storyBlock(story: MultishotStory): string {
  const lines = [
    story.purpose ? `The reel: ${story.purpose}` : "",
    story.before.length ? `The script shots just before these:\n${story.before.map((s) => `${s.label}: ${s.text.trim()}`).join("\n")}` : "",
  ].filter(Boolean);
  return lines.length ? `Story context (to read, never to write; it says who the shots follow):\n${lines.join("\n")}` : "";
}

/** D622 — the line naming the script shot a cut came from, or "" when it did not come from one. */
export function scriptShotLine(story: MultishotStory, cutId: string): string {
  const label = story.labels?.[cutId];
  return label ? `  Script shot: ${label}` : "";
}

/** The line under a shot naming who is on screen in it, or "" when the script does not say. */
export function onScreenLine(story: MultishotStory, cutId: string): string {
  const people = story.onScreen[cutId];
  if (!people) return "";
  return `  On screen (from the script): ${people.length ? people.join(", ") : "no one (no person in this shot)"}`;
}

const LEAD_MARK = / \(the lead\)$/;

/** Whether two names are the same person: equal, or one is the other's first name ("James" and
 *  "James Joseph"), ignoring case. */
function samePerson(a: string, b: string): boolean {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `);
}

/** D640 — who the script puts on screen across a sequence's shots, and its cast: enough to tell
 *  whether a line's speaker is seen. Null when the script does not say who is on screen in every
 *  shot. Plain data, so the browser can decide the same way the request does. */
export type VoPlacement = { shown: string[]; cast: string[] };

export function voPlacement(story: MultishotStory, cutIds: string[]): VoPlacement | null {
  if (cutIds.length === 0) return null;
  const lists = cutIds.map((id) => story.onScreen[id]);
  if (lists.some((l) => l === undefined)) return null;
  return { shown: lists.flat().map((n) => n.replace(LEAD_MARK, "")), cast: story.castNames ?? [] };
}

/** D629 — whether a named speaker is heard off-screen: the script puts them in none of the shots.
 *  A speaker the cast does not name, while someone is on screen, is left on camera, since they may
 *  be someone the script calls otherwise. The narrator is never "off-screen" here: it already is. */
export function isOffScreenSpeaker(speaker: string, placement: VoPlacement | null): boolean {
  const s = speaker.trim();
  if (!placement || !s || s === "narrator") return false;
  if (placement.shown.some((n) => samePerson(n, s))) return false;
  if (placement.shown.length > 0 && !placement.cast.some((n) => samePerson(n, s))) return false;
  return true;
}

/**
 * D629 — the sequence's lines, each named speaker marked off-screen when the script puts them in
 * none of these shots. Said "on camera" over a montage with nobody in it, the video model drew the
 * speaker in (Reel 42 S2). D640 — a line the operator placed by hand (on camera or off-screen in the
 * speaker list) keeps that choice.
 */
export function placeSequenceVoiceover(
  lines: VoLine[] | undefined,
  story: MultishotStory,
  cutIds: string[],
): VoLine[] | undefined {
  if (!lines?.length) return lines;
  const placement = voPlacement(story, cutIds);
  return lines.map((l) => {
    if (l.placed) return l;
    const { offScreen: _drop, ...rest } = l;
    void _drop;
    return isOffScreenSpeaker(l.speaker ?? "", placement) ? { ...rest, offScreen: true } : rest;
  });
}
