import type { ReelFinishListRow, ReelVersionRow, ReelVideoRun } from "@/lib/db/types";
import { CLIP_FAILED, CLIP_PERSON_REFUSED, CLIP_SHEET_REFUSED, CLIP_STOPPED, CLIP_STUCK_MS, SHEET_MISS, type SheetMiss } from "../constants";
import { toClipFinish } from "../finish/rows";
import { toShotText } from "../rows";
import type { ClipAvatar, ClipRecord, ClipSent, ClipShape, ClipSheetRecord, ClipStatus, ClipStep, ClipWriter, ReelClip } from "../schema";

// A reel's clips (D711): finished ones are rows of the versions table owned by the reel, one being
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
    ...(typeof clip.resolution === "string" && clip.resolution ? { resolution: clip.resolution } : {}),
    seconds: typeof clip.seconds === "number" && Number.isFinite(clip.seconds) ? clip.seconds : 0,
    avatar: toAvatar(clip.avatar),
    skipped: strings(clip.skipped),
    pictures: strings(clip.pictures),
    shots: Array.isArray(clip.shots) ? clip.shots.map(toShotText) : [],
  };
}

const isSheetMiss = (v: unknown): v is SheetMiss => typeof v === "string" && Object.hasOwn(SHEET_MISS, v);

/** The `sheet` kept beside a clip's prompt (D745). Null on an older clip, a wrong shape or an unknown reason. */
export function readClipSheet(inputs: unknown): ClipSheetRecord | null {
  const sheet = isObj(inputs) ? inputs.sheet : null;
  if (!isObj(sheet)) return null;
  if (sheet.sent === true) return { sent: true };
  return sheet.sent === false && isSheetMiss(sheet.miss) ? { sent: false, miss: sheet.miss } : null;
}

/** What a clip's video model was sent (D735): the `prompt` and `referenceUrls` kept beside `clip`.
 *  The storyboard, when sent, is the first picture and the avatar's is always the last. Null when no prompt was kept. */
export function readClipSent(inputs: unknown): ClipSent | null {
  if (!isObj(inputs) || typeof inputs.prompt !== "string" || !inputs.prompt.trim()) return null;
  const pictures = strings(inputs.referenceUrls);
  const hasAvatar = readClipRecord(inputs)?.avatar != null && pictures.length > 0;
  const sheet = readClipSheet(inputs);
  return {
    prompt: inputs.prompt, pictures, avatarAt: hasAvatar ? pictures.length - 1 : null, writer: readWriter(inputs.rewrite),
    sheetAt: sheet?.sent && pictures.length > 0 ? 0 : null,
    sheetMiss: sheet && !sheet.sent ? sheet.miss : null,
  };
}

/** Who wrote the prompt kept beside a `rewrite` record (D744). Only the outcome is read: the
 *  builder's prompt kept in the record stays on the server. */
function readWriter(rewrite: unknown): ClipWriter | null {
  if (!isObj(rewrite)) return null;
  if (rewrite.outcome === "used") return "rewrite";
  return rewrite.outcome === "refused" || rewrite.outcome === "failed" ? "own" : null;
}

/** The steps a clip being made has got to (D744): the `steps` kept in its run's inputs. Empty for anything else. */
export function readClipSteps(inputs: unknown): ClipStep[] {
  const steps = isObj(inputs) ? inputs.steps : null;
  if (!Array.isArray(steps)) return [];
  return steps.flatMap((s): ClipStep[] =>
    isObj(s) && (s.key === "prompt" || s.key === "clip") && (s.result === null || typeof s.result === "string")
      ? [{ key: s.key, result: s.result }] : []);
}

/** A failed clip's words: one of the sentences kept for a person when that is what was kept, else "stopped" (the sweep's own words are not for a person). */
export function clipErrorText(raw: string | null): string {
  return raw === CLIP_FAILED || raw === CLIP_PERSON_REFUSED || raw === CLIP_SHEET_REFUSED ? raw : CLIP_STOPPED;
}

const seconds = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** A run still running past CLIP_STUCK_MS has stopped without a word: it reads as failed, so Try
 *  again shows, and Make it then fails it for good (failStaleReelVideo). */
function runStatusNow(run: Pick<ReelVideoRun, "status" | "created_at">, now: number): ReelVideoRun["status"] {
  return run.status === "running" && now - Date.parse(run.created_at) > CLIP_STUCK_MS ? "failed" : run.status;
}

/** Every version is a ready clip, numbered from 1; a running run is one more (making), a failed or
 *  stopped run one more (failed). `finishes` is each clip's finish by its version's id (D730): a
 *  ready clip carries its own, and one with none carries null. */
export function toReelClips(versions: readonly ReelVersionRow[], run: ReelVideoRun | null, now: number, finishes: ReadonlyMap<string, ReelFinishListRow> = new Map()): ReelClip[] {
  const clips: ReelClip[] = versions.map((v, i) => {
    const record = readClipRecord(v.inputs_used);
    return {
      id: v.id, status: "ready", error: null, modelId: v.model_used ?? "", shape: record?.shape ?? "9:16",
      seconds: seconds(v.params_used?.durationSeconds), videoUrl: typeof v.output === "string" ? v.output : null,
      avatar: record?.avatar ?? null, skipped: record?.skipped ?? [], version: i + 1, createdAt: v.created_at,
      finish: toClipFinish(finishes.get(v.id), now), sent: readClipSent(v.inputs_used), steps: [], resolution: record?.resolution ?? null,
    };
  });
  const status = run ? runStatusNow(run, now) : null;
  if (run && (status === "running" || status === "failed")) {
    const stopped = run.status === "running";
    const record = readClipRecord(run.inputs_snapshot);
    const shape: ClipShape = record?.shape ?? "9:16";
    clips.push({
      id: run.id, status: status === "running" ? "making" : "failed",
      error: status === "running" ? null : stopped ? CLIP_STOPPED : clipErrorText(run.error), modelId: run.model_used ?? "", shape,
      seconds: record?.seconds || seconds(run.params_snapshot?.durationSeconds), videoUrl: null,
      avatar: record?.avatar ?? null, skipped: record?.skipped ?? [], version: null, createdAt: run.created_at, finish: null,
      sent: readClipSent(run.inputs_snapshot), steps: status === "running" ? readClipSteps(run.inputs_snapshot) : [], resolution: record?.resolution ?? null,
    });
  }
  return clips;
}

export function clipStateOf(run: Pick<ReelVideoRun, "status" | "created_at"> | null, now: number): ClipStatus | null {
  if (!run) return null;
  const status = runStatusNow(run, now);
  return status === "running" ? "making" : status === "succeeded" ? "ready" : "failed";
}
