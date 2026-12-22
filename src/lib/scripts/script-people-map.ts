// D686 — who the saved script puts in each shot, by cast id, keyed to the CANVAS Script node's shot
// index (the index a Shot's or Multishot's `seededFrom.shotIndexes` holds). Pure: the canvas-wide
// read (browser) and the per-node read (server) both build it here, so they cannot disagree.
import { shotLabel } from "@/lib/scripts/storyboard";
import type { ShotOnScreen } from "@/lib/avatars/in-shot";

export type ScriptCastEntry = { id: string; name: string; avatarId: string | null; isLead: boolean };
export type ScriptPeopleMap = { cast: ScriptCastEntry[]; shots: ShotOnScreen[] };

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const UNKNOWN = (label: string | null): ShotOnScreen => ({ label, onScreen: null, speaker: null, text: "" });
const records = (v: unknown): Raw[] =>
  Array.isArray(v) ? v.map((x) => (x && typeof x === "object" ? (x as Raw) : {})) : [];

export function scriptPeopleMap(canvasLabels: string[], doc: { cast: unknown; shots: unknown } | null): ScriptPeopleMap | null {
  if (!doc) return null;
  const cast = records(doc.cast).flatMap((c): ScriptCastEntry[] =>
    typeof c.id === "string" && typeof c.name === "string"
      ? [{ id: c.id, name: c.name, avatarId: typeof c.avatarId === "string" && c.avatarId ? c.avatarId : null, isLead: c.isLead === true }]
      : []);
  const docShots = records(doc.shots);
  const shots = canvasLabels.map((label): ShotOnScreen => {
    const i = docShots.findIndex((_, k) => shotLabel(k) === label);
    const s = i >= 0 ? docShots[i] : undefined;
    if (!s) return UNKNOWN(label);
    return {
      label,
      onScreen: Array.isArray(s.onScreen) ? s.onScreen.filter((id: unknown): id is string => typeof id === "string") : null,
      speaker: str(s.voSpeaker) || null,
      text: [str(s.visual), str(s.vo)].filter(Boolean).join(" "),
    };
  });
  return { cast, shots };
}

/** One entry per shot of the prompt node's Shot or Multishot. `positions` is the Multishot's cut
 *  count, or the Shot's own `shotIndexes.length`; a position with no script shot is unknown. */
export function shotsForNode(map: ScriptPeopleMap | null, seeded: { shotIndexes: number[]; positions: number }): ShotOnScreen[] {
  return Array.from({ length: seeded.positions }, (_, k) => {
    const index = seeded.shotIndexes[k];
    const shot = map && Number.isInteger(index) ? map.shots[index] : undefined;
    return shot ?? UNKNOWN(null);
  });
}

/** D686 — the saved script a Script node came from: its own `scriptId`, or for an older node the one
 *  frozen in its assets or storyboard. The server reads the same three places (`db/script-people`). */
export function savedScriptIdOf(data: Record<string, unknown>): string | null {
  const nested = (key: string) => (data[key] as { scriptId?: unknown } | undefined)?.scriptId;
  for (const v of [data.scriptId, nested("assets"), nested("storyboard")]) if (typeof v === "string" && v) return v;
  return null;
}
