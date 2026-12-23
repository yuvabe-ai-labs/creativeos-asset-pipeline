// D687 — the people of a prompt node's shot: every avatar the script brings, each joined to its cast
// member by avatar id, with the In this shot default and the operator's choice. Pure: the server
// (getPromptUpstream, the Seedance voice) and the browser (useShotPeople) call it with the same data.
import { inShotDefault, listLabels, type InShotWhy, type ShotOnScreen } from "./in-shot";
import { readPresenterSwitch } from "./presenter";
import type { ScriptPeopleMap } from "@/lib/scripts/script-people-map";

export type ScriptAvatar = { avatarNodeId: string; avatarId: string; name: string };
/** used: sent when in the shot. duplicate: another avatar of the same cast member is newer.
 *  noCast: the script has no saved cast, so only its newest avatar is used (as before D687).
 *  notInCast: linked to nobody in the cast while everyone in it already has an avatar, so it can
 *  only be an extra face (an older avatar of someone, left connected). */
export type PersonStatus = "used" | "duplicate" | "noCast" | "notInCast";
export type ShotPerson = {
  avatarNodeId: string;
  avatarId: string;
  name: string;
  castId: string | null;
  castName: string | null;
  isLead: boolean;
  status: PersonStatus;
  inShot: boolean;
  /** The operator set the switch; otherwise `inShot` is the script's default. */
  chosen: boolean;
  why: InShotWhy;
};

export function readPeopleSwitches(data: Record<string, unknown>): Record<string, { inShot: boolean }> {
  const raw = data.presenters;
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, { inShot: boolean }> = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const inShot = (v as { inShot?: unknown } | null)?.inShot;
    if (typeof inShot === "boolean") out[id] = { inShot };
  }
  return out;
}

export function resolveShotPeople(args: {
  /** Newest edge first. */
  avatars: ScriptAvatar[];
  people: ScriptPeopleMap | null;
  shots: ShotOnScreen[];
  promptData: Record<string, unknown>;
}): ShotPerson[] {
  const { avatars, people, shots, promptData } = args;
  const cast = people?.cast ?? [];
  const hasCast = cast.length > 0;
  const switches = readPeopleSwitches(promptData);
  const legacy = readPresenterSwitch(promptData.presenter);
  const seen = new Set<string>();
  const castFull = hasCast && cast.every((c) => avatars.some((a) => a.avatarId === c.avatarId));

  const rows = avatars.map((a, i) => {
    const member = hasCast ? cast.find((c) => c.avatarId === a.avatarId) ?? null : null;
    const status: PersonStatus = !hasCast ? (i === 0 ? "used" : "noCast")
      : !member ? (castFull ? "notInCast" : "used")
      : seen.has(member.id) ? "duplicate" : "used";
    if (member) seen.add(member.id);
    const d = inShotDefault({ castId: member?.id ?? null, name: member?.name ?? a.name, shots });
    return { a, member, status, d };
  });
  // The lead: the cast's lead when one of the used avatars is them, else the newest used avatar.
  const castLead = rows.findIndex((r) => r.member?.isLead && r.status === "used");
  const leadIndex = castLead >= 0 ? castLead : Math.max(0, rows.findIndex((r) => r.status === "used"));

  const out = rows.map(({ a, member, status, d }, i): ShotPerson => {
    const isLead = i === leadIndex;
    const stored = switches[a.avatarNodeId] ?? (isLead ? legacy : undefined);
    return {
      avatarNodeId: a.avatarNodeId,
      avatarId: a.avatarId,
      name: a.name,
      castId: member?.id ?? null,
      castName: member?.name ?? null,
      isLead,
      status,
      inShot: stored ? stored.inShot : d.inShot,
      chosen: Boolean(stored),
      why: d.why,
    };
  });
  return [...out.filter((p) => p.isLead), ...out.filter((p) => !p.isLead)];
}

export function peopleInShot<P extends ShotPerson>(people: P[]): P[] {
  return people.filter((p) => p.status === "used" && p.inShot);
}

/** D687 — a person switched off who has a line on camera in these shots: the line goes off-screen. */
export function lineOffWarning(person: ShotPerson, shots: ShotOnScreen[]): string | null {
  const castId = person.castId;
  if (person.inShot || !castId) return null;
  const labels = shots
    .filter((s) => s.speaker === castId && s.onScreen?.includes(castId))
    .map((s) => s.label ?? "this shot");
  if (labels.length === 0) return null;
  return `${person.name} has a line on camera in ${listLabels(labels)}. With them switched off, it is said off-screen.`;
}
