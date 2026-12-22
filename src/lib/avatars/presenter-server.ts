import "server-only";
import { getUpstreamOutputs, type UpstreamOutput } from "@/lib/db/nodes";
import { getNodeClientAndData, getScriptAvatarSources } from "@/lib/db/presenter";
import { getScriptNodePeople } from "@/lib/db/script-people";
import { shotsForNode } from "@/lib/scripts/script-people-map";
import { getAvatar } from "@/lib/db/avatars";
import type { Avatar } from "./schema";
import {
  matchingVoiceReference, presenterUpstreamRows, seedanceVoiceText, seededShots, withAvatarAsSpeaker,
} from "./presenter";
import { peopleInShot, resolveShotPeople, type ShotPerson } from "./people";
import { prepareNamedVoiceReference } from "./voice-reference";
import type { MultishotPlan } from "@/lib/nodes/multishot-plan";
import { fitVoices, speakerVoicesText, voiceSpeakers } from "@/lib/dialogue/voices";
import { isScriptAssetNode, scriptAssetRows, storyboardPanelRow, withScriptAssetImages } from "@/lib/scripts/asset-nodes";

// D299, D686 — the people of a shot, from the database, and the virtual inputs they become.

export type ShotPersonWithAvatar = ShotPerson & { avatar: Avatar };

/** D686 — the people the script that seeded this prompt node's Shot or Multishot brings, each with
 *  the In this shot default and the operator's choice. Archived avatars still count: what already
 *  uses an avatar keeps working (D287). A failed read of the script's people is unsure, never
 *  "nobody": it falls back to the newest avatar, in the shot, as before D686. */
export async function loadShotPeople(
  promptNodeId: string,
  ups: readonly UpstreamOutput[],
): Promise<ShotPersonWithAvatar[]> {
  const seeded = seededShots(ups);
  if (!seeded) return [];
  const owner = await getNodeClientAndData(promptNodeId);
  if (!owner) return [];
  const [sources, people] = await Promise.all([
    getScriptAvatarSources(seeded.scriptNodeId),
    getScriptNodePeople(seeded.scriptNodeId, owner.clientId).catch((e: unknown) => {
      console.error("[shot-people]", e instanceof Error ? e.message : e);
      return null;
    }),
  ]);
  if (sources.length === 0) return [];
  const avatars = await Promise.all(sources.map((s) => getAvatar(owner.clientId, s.avatarId)));
  const found = new Map(sources.flatMap((s, i) => {
    const avatar = avatars[i];
    return avatar ? [[s.avatarNodeId, { ...s, avatar }] as const] : [];
  }));
  const resolved = resolveShotPeople({
    avatars: [...found.values()].map((f) => ({ avatarNodeId: f.avatarNodeId, avatarId: f.avatarId, name: f.avatar.name })),
    people,
    shots: shotsForNode(people, seeded),
    promptData: owner.data,
  });
  return resolved.flatMap((p) => {
    const f = found.get(p.avatarNodeId);
    return f ? [{ ...p, avatar: f.avatar }] : [];
  });
}

/** The upstream with a virtual row (front, then sheet, D308) for each person in the shot not
 *  already wired in. With one person, the script's on-camera speaker is renamed as them
 *  (`withAvatarAsSpeaker`), so the writer, the stored prompt and the request all say the same person
 *  speaks; with two or more, names stay as the script has them. */
export function withPeopleRows(ups: UpstreamOutput[], people: ShotPersonWithAvatar[]): UpstreamOutput[] {
  const inShot = peopleInShot(people).filter((p) => !ups.some((u) => u.nodeId === p.avatarNodeId));
  if (inShot.length === 0) return ups;
  const alone = inShot.length === 1;
  const rows = inShot.flatMap((p) => presenterUpstreamRows(p.avatarNodeId, p.avatar, alone || p.isLead));
  if (rows.length === 0) return ups;
  return [...(alone ? withAvatarAsSpeaker(ups, inShot[0].avatar.name) : ups), ...rows];
}

/** D436 — an Avatar node wired straight into this node (a prompt node, or a gen node directly) is a
 *  set of images: its front, then its sheet when current, as the same rows the presenter becomes,
 *  in its place, so every reader of the upstream already handles them. One that no longer exists
 *  or has no front yet drops out. Use on every gen-side read of a node's own upstream. */
export async function withAvatarImages(nodeId: string, ups: UpstreamOutput[]): Promise<UpstreamOutput[]> {
  if (!ups.some((u) => u.type === "avatar")) return ups;
  const owner = await getNodeClientAndData(nodeId);
  const avatars = await Promise.all(
    ups.map((u) => {
      const avatarId = u.data.avatarId;
      return owner && u.type === "avatar" && typeof avatarId === "string" ? getAvatar(owner.clientId, avatarId) : null;
    }),
  );
  return ups.flatMap((u, i) => {
    if (u.type !== "avatar") return [u];
    const avatar = avatars[i];
    return avatar ? presenterUpstreamRows(u.nodeId, avatar, false) : [];
  });
}

/** A prompt node's upstream as everything downstream should see it — wired avatars as images, and
 *  the presenter as a virtual File input when it is in the shot. Use this, not
 *  `getUpstreamOutputs`, wherever a Prompt, Motion Prompt or Multishot Prompt node's upstream is read. */
export async function getPromptUpstream(nodeId: string): Promise<UpstreamOutput[]> {
  return (await getPromptUpstreamWithPeople(nodeId)).ups;
}

/** The same, with the people in the script's shots it read on the way (D686: the Multishot writer
 *  names them), so a caller that needs both reads them once. */
export async function getPromptUpstreamWithPeople(nodeId: string): Promise<{ ups: UpstreamOutput[]; people: ShotPersonWithAvatar[] }> {
  const direct = withScriptAssetImages(await withAvatarImages(nodeId, await getUpstreamOutputs(nodeId)));
  const { ups, panels } = await withShotAssets(direct);
  const people = await loadShotPeople(nodeId, ups);
  const withPresenter = withPeopleRows(ups, people);
  // D453 — storyboard panels last of all, after the presenter too: the order is a signal the video
  // model reads, and a sketch must never lead the real pictures.
  const seen = new Set(withPresenter.map((u) => u.nodeId));
  return { ups: [...withPresenter, ...panels.filter((p) => !seen.has(p.nodeId))], people };
}

/**
 * D450 — the Product and Location nodes wired into this prompt node's Shot or Multishot, as image
 * rows after the node's own. The one place a picture wired to a shot is read (D383 still holds for
 * every other image there): Fan out wires a script's assets to the clips that use them, and the
 * clip's prompt is where they have to arrive. One read per shot row, which is normally one.
 */
async function withShotAssets(ups: UpstreamOutput[]): Promise<{ ups: UpstreamOutput[]; panels: UpstreamOutput[] }> {
  const shots = ups.filter((u) => u.type === "shot" || u.type === "multishot");
  if (shots.length === 0) return { ups, panels: [] };
  const batches = await Promise.all(shots.map((s) => getUpstreamOutputs(s.nodeId)));
  const seen = new Set(ups.map((u) => u.nodeId));
  const out = [...ups];
  const rows = batches.flat();
  const assets = rows.filter(isScriptAssetNode).flatMap(scriptAssetRows);
  for (const row of assets) {
    if (seen.has(row.nodeId)) continue;
    seen.add(row.nodeId);
    out.push(row);
  }
  // D452 — and its storyboard panels, which the caller places last.
  const panels = rows.map(storyboardPanelRow).filter((r): r is UpstreamOutput => r !== null && !seen.has(r.nodeId));
  return { ups: out, panels };
}

/** D440 — a gen node takes what is wired into its prompt node as well as what is wired into it, as
 *  Video Gen always did through a Multishot Prompt: the prompt node's upstream (its images, wired
 *  avatars and the presenter in the shot) after the node's own, direct edges first, each node once.
 *  `promptTypes` names which prompt nodes count for this gen node. */
export async function withPromptInputs(
  ups: UpstreamOutput[],
  promptTypes: readonly string[],
): Promise<UpstreamOutput[]> {
  const prompts = ups.filter((u) => promptTypes.includes(u.type));
  if (prompts.length === 0) return ups;
  const batches = await Promise.all(prompts.map((p) => getPromptUpstream(p.nodeId)));
  const seen = new Map(ups.map((u) => [u.nodeId, u]));
  for (const u of batches.flat()) if (!seen.has(u.nodeId)) seen.set(u.nodeId, u);
  return [...seen.values()];
}

/** What an Image Gen node is fed: its own inputs (a wired Avatar as its images, a script's assets as
 *  theirs), then what is wired into its Prompt (D436, D440). The one read both image-generate and
 *  the focus view's compile-preview make, so the rail shows the pictures the request sends. */
export async function getImageGenUpstream(nodeId: string): Promise<UpstreamOutput[]> {
  return withPromptInputs(
    withScriptAssetImages(await withAvatarImages(nodeId, await getUpstreamOutputs(nodeId))),
    ["prompt"],
  );
}

export type SeedanceVoice = {
  avatarId: string;
  /** The audio Seedance is given, or null when there is none to give. */
  referenceAudioUrl: string | null;
  /** What the request's text adds about it, or null without a reference. */
  text: string | null;
};

/**
 * On Seedance, the presenter's voice as an audio reference (D299): the voice reference matching
 * the avatar's declaration, made on demand for a named voice whose reference is not there yet
 * (the voice route makes it after declaring; this covers it failing or not having run). Null when
 * the presenter is not the one person in the shot. With no voice, or a reference that cannot be made, the
 * generation goes ahead without audio and Seedance invents a voice — recorded, never refused.
 */
export async function presenterVoiceForSeedance(
  promptNodeId: string,
  promptUps: readonly UpstreamOutput[],
): Promise<SeedanceVoice | null> {
  // D686 — a voice is applied for one speaker only: with two or more people in the shot, the
  // model's own voices are kept until applying several is decided.
  const inShot = peopleInShot(await loadShotPeople(promptNodeId, promptUps));
  if (inShot.length !== 1) return null;
  const { avatar } = inShot[0];
  if (!avatar.voice) return { avatarId: avatar.id, referenceAudioUrl: null, text: null };
  const reference =
    matchingVoiceReference(avatar) ??
    (avatar.voice.mode === "named" ? await prepareNamedVoiceReference(avatar.clientId, avatar) : null);
  return {
    avatarId: avatar.id,
    referenceAudioUrl: reference?.url ?? null,
    text: reference ? seedanceVoiceText(avatar.voice) : null,
  };
}

/** The audio Seedance is given for an avatar's voice, made on demand for a named voice (D299). */
async function voiceReferenceFor(avatar: Avatar): Promise<{ url: string; seconds: number } | null> {
  if (!avatar.voice) return null;
  const reference =
    matchingVoiceReference(avatar) ??
    (avatar.voice.mode === "named" ? await prepareNamedVoiceReference(avatar.clientId, avatar) : null);
  return reference ? { url: reference.url, seconds: reference.durationSeconds } : null;
}

export type SpeakerVoices = {
  /** In the order the prompt numbers them: @Audio 1, 2… */
  urls: string[];
  /** Cast id → its @Audio number, for renderPlan. */
  voiceRefs: Record<string, number>;
  /** Which avatar each reference is, for the generation record. */
  avatarIds: string[];
  text: string;
};

/**
 * D687 — on Seedance, each speaker's own voice for a plan with lines, numbered by their first line
 * said on camera or over a shot with nobody in it. At most 10, 30 s in all; a speaker left out is
 * described in words. Null when no speaker has a voice to send: Seedance then uses its own.
 */
export async function speakerVoicesForSeedance(
  promptNodeId: string,
  promptUps: readonly UpstreamOutput[],
  plan: MultishotPlan,
): Promise<SpeakerVoices | null> {
  const order = voiceSpeakers(plan);
  if (order.length === 0) return null;
  const people = (await loadShotPeople(promptNodeId, promptUps)).filter((p) => p.status === "used" && p.castId);
  const found = await Promise.all(order.map(async (castId) => {
    const person = people.find((p) => p.castId === castId);
    const ref = person ? await voiceReferenceFor(person.avatar) : null;
    return person && ref ? [{ castId, seconds: ref.seconds, url: ref.url, avatarId: person.avatar.id, name: plan.people?.find((x) => x.castId === castId)?.name ?? person.castName ?? person.name }] : [];
  }));
  const fit = fitVoices(found.flat());
  if (fit.length === 0) return null;
  return {
    urls: fit.map((f) => f.url),
    voiceRefs: Object.fromEntries(fit.map((f, i) => [f.castId, i + 1])),
    avatarIds: fit.map((f) => f.avatarId),
    text: speakerVoicesText(fit.map((f) => f.name)),
  };
}
