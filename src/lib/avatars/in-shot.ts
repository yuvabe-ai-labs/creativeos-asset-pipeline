// D686 — whether a person is in a prompt node's shot by default, from the saved script, by cast id.
// Pure and browser-safe: the People list and the request both call it, so the switch shows what is
// sent. Off ONLY when certain; anything unsure is on, because a face missing from a shot the person
// is in gives the wrong person, which is worse than an extra face.

/** One shot of the prompt node as the script knows it. `onScreen` is null when the shot is not
 *  traced to a script shot with an on-screen list (a cut added by hand, a pasted script).
 *  `speaker` is the script shot's `voSpeaker` (a cast id, "narrator", or null). `text` is the
 *  script shot's visual and vo, for the mention check. */
export type ShotOnScreen = { label: string | null; onScreen: string[] | null; speaker: string | null; text: string };

export type InShotWhy =
  | { kind: "unlinked" }
  | { kind: "unknown" }
  | { kind: "onScreen"; labels: string[] }
  | { kind: "someUnknown"; notIn: string[] }
  | { kind: "mentioned"; label: string }
  | { kind: "offScreen" };

export type InShotDefault = { inShot: boolean; why: InShotWhy };

const WORD = "\\p{L}\\p{M}\\p{N}";
const labelOf = (s: ShotOnScreen) => s.label ?? "this shot";

/** The cast name as words: bracketed notes dropped ("Woman 1 (Lead)" → "woman 1"). */
export function nameForMatch(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*/g, " ").trim().replace(/\s+/g, " ").toLowerCase();
}

/** Whether `text` names the person as whole words. */
export function mentionsName(text: string, name: string): boolean {
  const n = nameForMatch(name);
  if (!n) return false;
  const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
  return new RegExp(`(^|[^${WORD}])${escaped}($|[^${WORD}])`, "iu").test(text);
}

export function inShotDefault(args: { castId: string | null; name: string; shots: ShotOnScreen[] }): InShotDefault {
  const { castId } = args;
  if (!castId) return { inShot: true, why: { kind: "unlinked" } };
  const known = args.shots.filter((s): s is ShotOnScreen & { onScreen: string[] } => s.onScreen !== null);
  if (known.length === 0) return { inShot: true, why: { kind: "unknown" } };
  const on = known.filter((s) => s.onScreen.includes(castId));
  if (on.length > 0) return { inShot: true, why: { kind: "onScreen", labels: on.map(labelOf) } };
  if (known.length < args.shots.length) return { inShot: true, why: { kind: "someUnknown", notIn: known.map(labelOf) } };
  const named = known.find((s) => mentionsName(s.text, args.name));
  if (named) return { inShot: true, why: { kind: "mentioned", label: labelOf(named) } };
  return { inShot: false, why: { kind: "offScreen" } };
}

/** "S1", "S1 and S2", "S1, S2 and S3"; each label once. */
export function listLabels(labels: string[]): string {
  const u = [...new Set(labels)];
  return u.length <= 1 ? (u[0] ?? "") : `${u.slice(0, -1).join(", ")} and ${u[u.length - 1]}`;
}

/** The line under a person in the People list. */
export function inShotWhyText(why: InShotWhy, name: string): string {
  switch (why.kind) {
    case "unlinked": return "Not linked to anyone in the script";
    case "unknown": return "The script doesn't say who is in these shots";
    case "onScreen": return `On screen in ${listLabels(why.labels)}, from the script`;
    case "someUnknown": return `Not in ${listLabels(why.notIn)}; the other shots aren't in the script`;
    case "mentioned": return `${why.label} mentions ${name}`;
    case "offScreen": return "Not on screen in these shots. Their lines are heard, not seen.";
  }
}
