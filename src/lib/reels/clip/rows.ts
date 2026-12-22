import type { ReelVersionRow, ReelVideoRun } from "@/lib/db/types";
import { CLIP_FAILED, CLIP_PERSON_REFUSED, CLIP_STOPPED } from "../constants";
import { toShotText } from "../rows";
import type { ClipAvatar, ClipRecord, ClipShape, ClipStatus, ReelClip } from "../schema";

// A reel's clips (D702): finished ones are rows of the versions table owned by the reel, one being
// made or failed is the reel's video run. Read loosely: a wrong shape becomes empty, never a crash.

type Row = Record<string, unknown>;
const isObj = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function toAvatar(v: unknown): ClipAvatar | null {
  if (!isObj(v) || typeof v.url !== "string") return null;
  if (v.kind === "picture") return { kind: "picture", url: v.url };
  if (v.kind === "avatar" && typeof v.avatarId === "string") return { kind: "avatar", avatarId: v.avatarId, url: v.url };
  return null;
}

/** What a clip was made from: the `clip` kept in a run's inputs or a version's inputs_used. Null when there is none. */
export function readClipRecord(inputs: unknown): ClipRecord | null {
  const clip = isObj(inputs) ? inputs.clip : null;
  if (!isObj(clip)) return null;
  return {
    shape: clip.shape === "16:9" ? "16:9" : "9:16",
    seconds: typeof clip.seconds === "number" && Number.isFinite(clip.seconds) ? clip.seconds : 0,
    avatar: toAvatar(clip.avatar),
    skipped: strings(clip.skipped),
    pictures: strings(clip.pictures),
    shots: Array.isArray(clip.shots) ? clip.shots.map(toShotText) : [],
  };
}

/** A failed clip's words: one of the three sentences when that is what was kept, else "stopped" (the sweep's own words are not for a person). */
export function clipErrorText(raw: string | null): string {
  return raw === CLIP_FAILED || raw === CLIP_PERSON_REFUSED ? raw : CLIP_STOPPED;
}

const seconds = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Every version is a ready clip, numbered from 1; a running run is one more (making), a failed run one more (failed). */
export function toReelClips(versions: readonly ReelVersionRow[], run: ReelVideoRun | null): ReelClip[] {
  const clips: ReelClip[] = versions.map((v, i) => {
    const record = readClipRecord(v.inputs_used);
    return {
      id: v.id, status: "ready", error: null, modelId: v.model_used ?? "", shape: record?.shape ?? "9:16",
      seconds: seconds(v.params_used?.durationSeconds), videoUrl: typeof v.output === "string" ? v.output : null,
      avatar: record?.avatar ?? null, skipped: record?.skipped ?? [], version: i + 1, createdAt: v.created_at,
    };
  });
  if (run && (run.status === "running" || run.status === "failed")) {
    const record = readClipRecord(run.inputs_snapshot);
    const shape: ClipShape = record?.shape ?? "9:16";
    clips.push({
      id: run.id, status: run.status === "running" ? "making" : "failed",
      error: run.status === "failed" ? clipErrorText(run.error) : null, modelId: run.model_used ?? "", shape,
      seconds: record?.seconds || seconds(run.params_snapshot?.durationSeconds), videoUrl: null,
      avatar: record?.avatar ?? null, skipped: record?.skipped ?? [], version: null, createdAt: run.created_at,
    });
  }
  return clips;
}

export function clipStateOf(run: Pick<ReelVideoRun, "status"> | null): ClipStatus | null {
  if (!run) return null;
  return run.status === "running" ? "making" : run.status === "succeeded" ? "ready" : "failed";
}
