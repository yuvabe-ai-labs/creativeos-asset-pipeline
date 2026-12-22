// D686 — the people a Multishot writer may name and who the script puts on screen in each cut. Pure.
import type { ShotPerson } from "@/lib/avatars/people";
import type { RosterEntry } from "@/lib/nodes/mentions/roster";
import type { ScriptPeople } from "@/lib/db/scripts";
import type { DialoguePerson, LineCastMember } from "./lines";

type Portrait = { look: string; voice: string };

/**
 * The cast members in the shot (plan 1's People list, switched on), each with the handle their front
 * picture has in this write's roster, and their look and voice. A person with no picture in the
 * roster, or not joined to the cast, cannot be named.
 */
export function clipPeople(args: {
  people: ShotPerson[];
  roster: Pick<RosterEntry, "id" | "handle">[];
  portraits: Map<string, Portrait>;
}): DialoguePerson[] {
  const seen = new Set<string>();
  return args.people.flatMap((p) => {
    if (p.status !== "used" || !p.inShot || !p.castId || seen.has(p.castId)) return [];
    const front = args.roster.find((r) => r.id === p.avatarNodeId);
    if (!front) return [];
    seen.add(p.castId);
    const portrait = args.portraits.get(p.castId);
    return [{
      castId: p.castId, name: p.castName ?? p.name, handle: front.handle, refId: p.avatarNodeId,
      look: portrait?.look ?? "", voice: portrait?.voice ?? "", isLead: p.isLead,
    }];
  });
}

/**
 * Who is on screen in each cut, by cast id, from the script's shot it came from; null when the cut
 * has no script shot. Someone the operator switched on by hand counts as on screen wherever the
 * script gives a list, because they chose to put them in the clip.
 */
export function onScreenByCut(args: {
  cutIds: string[];
  shotIndexes: number[];
  onScreen: string[][];
  chosenOn: string[];
}): Record<string, string[] | null> {
  return Object.fromEntries(args.cutIds.map((id, k) => {
    const index = args.shotIndexes[k];
    const list = Number.isInteger(index) ? args.onScreen[index] : undefined;
    return [id, list ? [...new Set([...list, ...args.chosenOn])] : null];
  }));
}

/** The cast as lines are joined to it: each member with the name of the avatar it is linked to. */
export function lineCast(cast: ScriptPeople["cast"], people: ShotPerson[]): LineCastMember[] {
  return cast.map((c) => ({
    id: c.id,
    name: c.name,
    aliases: people.filter((p) => p.castId === c.id && p.name !== c.name).map((p) => p.name),
  }));
}
