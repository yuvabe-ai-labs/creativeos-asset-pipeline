// D687 — a sequence's lines and people as the Multishot writer is given them. Pure: the route and
// the tests build the same blocks. Lines are numbered L1, L2… in the sequence's order for one write;
// the plan stores what each id meant, so a saved plan renders the same later.
import type { VoLine } from "@/lib/nodes/reel-script";
import { SECONDS_PER_WORD, spokenWords } from "@/lib/scripts/copilot/speaking-length";

/** One person the writer may name: a cast member in the shot, with their picture's handle. */
export type DialoguePerson = {
  castId: string;
  name: string;
  /** The roster handle of their front picture ("ramya"), written as "@ramya" in the turn. */
  handle: string;
  /** The Avatar node id: the picture a stored plan cites as `@[Name](refId)`. */
  refId: string;
  look: string;
  voice: string;
  isLead: boolean;
};

export type DialogueLine = {
  id: string;
  text: string;
  /** The cast member who says it; null for a narrator or a speaker the cast does not have. */
  castId: string | null;
  /** The cast name when joined, "narrator", or the script's own name for an unjoined speaker. */
  speaker: string;
  /** The speaker as the line itself names them, so a later change of speaker is seen (planLinesStale). */
  saidBy: string;
  narrator: boolean;
  delivery: string;
  language: string;
  /** The seconds its words take to say (0.4 s a word), without the start and finish a shot adds once. */
  seconds: number;
  /** D692 — who the script says it is said to: a cast id or "camera". Absent when it does not say. */
  to?: string;
};

/** A cast member as the lines are joined to it; `aliases` are other names it goes by (its avatar's). */
export type LineCastMember = { id: string; name: string; aliases?: string[] };

/** D687 — the seconds a line's words take, to a tenth. The shot adds its start and finish once
 *  (LINE_LEAD_SECONDS, check.ts), so lines said one after another are not each given it. */
export function lineSeconds(text: string): number {
  return Math.round(spokenWords(text) * SECONDS_PER_WORD * 10) / 10;
}

const norm = (s: string) => s.replace(/\([^)]*\)/g, " ").trim().replace(/\s+/g, " ").toLowerCase();

export function dialogueLines(
  lines: VoLine[] | undefined,
  cast: LineCastMember[],
): { lines: DialogueLine[]; unlinked: string[] } {
  const unlinked: string[] = [];
  const named = (raw: string) => {
    const want = norm(raw);
    const hits = cast.filter((c) => [c.name, ...(c.aliases ?? [])].some((n) => norm(n) === want));
    return hits.length === 1 ? hits[0] : undefined;
  };
  const out = (lines ?? []).filter((l) => l.text.trim()).map((l, i): DialogueLine => {
    const raw = (l.speaker ?? "").trim();
    const narrator = !raw || raw === "narrator";
    const byId = l.castId ? cast.find((c) => c.id === l.castId) : undefined;
    // The name wins when it plainly names someone else: the speaker was changed after the line was
    // linked, and the old cast id would put the line in the wrong mouth.
    const byName = named(raw);
    const member = narrator ? undefined : byName && byId && byName.id !== byId.id ? byName : byId ?? byName;
    if (!narrator && !member && !unlinked.includes(raw)) unlinked.push(raw);
    return {
      id: `L${i + 1}`,
      text: l.text.trim(),
      castId: member?.id ?? null,
      speaker: narrator ? "narrator" : member?.name ?? raw,
      saidBy: narrator ? "narrator" : raw,
      narrator,
      delivery: l.delivery?.trim() ?? "",
      language: l.language?.trim() ?? "",
      seconds: lineSeconds(l.text),
    };
  });
  return { lines: out, unlinked };
}

export function castBlock(people: DialoguePerson[]): string {
  if (people.length === 0) return "";
  return "People in this clip. Only these may speak, be spoken to or listen:\n" +
    people.map((p) => `  @${p.handle}: ${[p.name, p.look].filter(Boolean).join(", ")}`).join("\n");
}

export function linesBlock(lines: DialogueLine[], people: DialoguePerson[]): string {
  if (lines.length === 0) return "";
  const who = (l: DialogueLine) => {
    if (l.narrator) return "narrator, never on screen";
    const p = people.find((x) => x.castId === l.castId);
    return p ? `@${p.handle}` : `${l.speaker}, not in this clip's pictures`;
  };
  // D692 — who the script says it is said to, so the writer keeps it (code holds it to this after).
  const saidTo = (l: DialogueLine) => {
    if (!l.to || l.narrator) return "";
    if (l.to === "camera") return " · to camera";
    const p = people.find((x) => x.castId === l.to);
    return p ? ` · to @${p.handle}` : "";
  };
  return "The lines, in order. Place every one in a shot (see LINES). Never write their words in a beat:\n" +
    lines.map((l) => `  ${l.id} · ${who(l)}${saidTo(l)} · "${l.text}"${l.delivery ? ` (${l.delivery})` : ""} · about ${l.seconds} s`).join("\n");
}

/** D687 §10 — people whose looks read the same, which the model may blend into one. One note a pair. */
export function sameLookNotes(people: DialoguePerson[]): string[] {
  const notes: string[] = [];
  people.forEach((a, i) => {
    for (const b of people.slice(i + 1)) {
      if (a.look.trim() && norm(a.look) === norm(b.look)) {
        notes.push(`${a.name} and ${b.name} have the same look ("${a.look.trim()}"). Change one on the script's cast card so the video can tell them apart.`);
      }
    }
  });
  return notes;
}
