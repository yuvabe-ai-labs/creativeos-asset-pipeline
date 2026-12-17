// D483 — Video Gen's Edit mode. Client-safe: the focus view, History and the route all read this.
import { videoEditSecondsUsd, videoEstimateUsd } from "@/lib/ai-models/video-price";
import type { AiModelPrice, CreditSettings } from "@/lib/ai-models/types";
import { creditsFromUsd } from "@/lib/credits/units";
import {
  GEMINI_OMNI_11_MODEL_ID, GEMINI_OMNI_12_MODEL_ID, GEMINI_OMNI_MODEL_ID,
  HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID, KLING_4_MODEL_ID,
} from "@/lib/ai-models/model-ids";
import { modelPickerLabel, type VideoModels } from "@/lib/ai-models/model-lists";

export const VIDEO_EDIT_RESOLUTIONS = ["360p", "480p", "720p", "1080p", "4k"] as const;
export type VideoEditResolution = (typeof VIDEO_EDIT_RESOLUTIONS)[number];
export const VIDEO_EDIT_DEFAULT_RESOLUTION: VideoEditResolution = "720p";
/** What Omni edits come back in. The other edit models' are on their catalog rows (D651). */
export const OMNI_EDIT_RESOLUTIONS: readonly VideoEditResolution[] = ["360p", "720p", "1080p", "4k"];

/** A resolution as lines: "720p" is 720, "2k" 1080 and "4k" 2160. Null when it names none. */
function linesOf(resolution: unknown): number | null {
  if (typeof resolution !== "string") return null;
  const r = resolution.trim().toLowerCase();
  const lines = r.endsWith("k") ? Number(r.slice(0, -1)) * 540 : Number.parseInt(r, 10);
  return Number.isFinite(lines) && lines > 0 ? lines : null;
}

/**
 * The resolution an edit starts at: the take's own, or the closest one the edit model offers (on
 * Omni a 480p take edits at 360p, a 2k one at 1080p), so the edit comes back looking like the take.
 * 720p when the take recorded none.
 */
export function editResolutionForTake(
  takeResolution: unknown,
  offered: readonly VideoEditResolution[] = OMNI_EDIT_RESOLUTIONS,
): VideoEditResolution {
  const lines = linesOf(takeResolution);
  if (lines === null) return VIDEO_EDIT_DEFAULT_RESOLUTION;
  const away = (x: VideoEditResolution) => Math.abs((linesOf(x) ?? 0) - lines);
  return offered.reduce((best, x) => (away(x) < away(best) ? x : best));
}

/** The models whose edits are written in code: Omni newest first (D483/D484), then the fal models (D651). */
export const VIDEO_EDIT_MODEL_IDS = [
  GEMINI_OMNI_12_MODEL_ID, GEMINI_OMNI_11_MODEL_ID, KLING_4_MODEL_ID, HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID,
] as const;
export type VideoEditModelId = (typeof VIDEO_EDIT_MODEL_IDS)[number];
export const VIDEO_EDIT_DEFAULT_MODEL_ID = GEMINI_OMNI_MODEL_ID as VideoEditModelId;

export function isVideoEditModelId(v: unknown): v is VideoEditModelId {
  return VIDEO_EDIT_MODEL_IDS.includes(v as VideoEditModelId);
}

export function isOmniEditModel(modelId: string): boolean {
  return modelId === GEMINI_OMNI_12_MODEL_ID || modelId === GEMINI_OMNI_11_MODEL_ID;
}

/** D651 — the models an edit can run on now: Omni, and each other one whose catalog row says it edits. */
export function videoEditModelIds(videos: VideoModels): VideoEditModelId[] {
  return VIDEO_EDIT_MODEL_IDS.filter((id) => isOmniEditModel(id) || videos.get(id)?.videoEdit);
}

/**
 * D563 — the model an edit of this take counts as its own (a hidden edit model keeps running
 * there): the model the take was last edited with, else the node's. The route and the panel
 * both read it, so they agree on what is offered.
 */
export function editOwnModelId(baseInputsUsed: unknown, nodeModelId: string | null): string | null {
  const inputs = baseInputsUsed && typeof baseInputsUsed === "object" ? (baseInputsUsed as { videoEdit?: unknown }) : null;
  return readVideoEdit(inputs?.videoEdit)?.modelId ?? nodeModelId;
}

/**
 * D566 — the edit model to start on: the newest one offered on this take, else the default.
 * D651 — a take whose own model is Kling 4.0 or HappyWan starts on that model.
 */
export function firstOfferedEditModel(videos: VideoModels, ownModelId: string | null): VideoEditModelId {
  const offered = videoEditModelIds(videos).filter((id) => videos.isOffered(id, ownModelId));
  return offered.find((id) => id === ownModelId && !isOmniEditModel(id)) ?? offered[0] ?? VIDEO_EDIT_DEFAULT_MODEL_ID;
}

export type VideoEditLimits = {
  label: string;
  maxSeconds: number;
  maxReferences: number;
  resolutions: readonly VideoEditResolution[];
  minSeconds?: number;
  minTakeLines?: number;
};

/**
 * What a model allows for an edit, read off its catalog row so it can't drift from generation:
 * the longest take, the most references and the resolutions. Omni's are its generation limits
 * (edits were tested on 3–6 s takes on 1.1); the others' are the row's videoEdit (D651).
 */
export function videoEditLimitsFor(videos: VideoModels, modelId: VideoEditModelId): VideoEditLimits {
  const spec = videos.specOrDefault(modelId);
  const edit = isOmniEditModel(modelId) ? undefined : spec.videoEdit;
  return {
    // "4.0" on its own names no model in a sentence, so Kling's is written in full.
    label: modelId === KLING_4_MODEL_ID ? spec.label : modelPickerLabel(spec),
    maxSeconds: edit?.maxSeconds ?? spec.maxDurationSeconds,
    maxReferences: edit?.maxReferences ?? spec.imageInputs.maxReferenceImages,
    resolutions: edit ? VIDEO_EDIT_RESOLUTIONS.filter((r) => edit.resolutions.includes(r)) : OMNI_EDIT_RESOLUTIONS,
    ...(edit?.minSeconds ? { minSeconds: edit.minSeconds } : {}),
    ...(edit?.minTakeLines ? { minTakeLines: edit.minTakeLines } : {}),
  };
}

/** Why this take can't be edited on this model (its length or its size), or null. The panel and the route both ask. */
export function videoEditTakeRefusal(
  videos: VideoModels,
  modelId: VideoEditModelId,
  take: { durationSeconds: number; resolution: unknown },
): string | null {
  const { label, maxSeconds, minSeconds, minTakeLines } = videoEditLimitsFor(videos, modelId);
  if (take.durationSeconds > maxSeconds) return videoEditTooLongMessage(videos, modelId);
  if (minSeconds && take.durationSeconds < minSeconds) return `${label} edits takes of ${minSeconds} seconds or longer.`;
  const lines = linesOf(take.resolution);
  if (minTakeLines && lines !== null && lines < minTakeLines) {
    return `This take is too small for ${label}. Pick another model, or a take of 720p or larger.`;
  }
  return null;
}

export function videoEditTooLongMessage(videos: VideoModels, modelId: VideoEditModelId): string {
  const { label, maxSeconds } = videoEditLimitsFor(videos, modelId);
  return `${label} edits takes up to ${maxSeconds} seconds.`;
}

export function videoEditTooManyReferencesMessage(videos: VideoModels, modelId: VideoEditModelId): string {
  const { label, maxReferences } = videoEditLimitsFor(videos, modelId);
  return `${label} takes up to ${maxReferences} references. Untick some.`;
}

export const VIDEO_EDIT_REFUSED_MESSAGE =
  "This edit can't be made. Takes with children, or changing one person into another, are refused.";
export const VIDEO_EDIT_FAILED_MESSAGE = "The edit didn't finish. Try again.";

/** What a person sees for a failed edit: the refusal as is, anything else in plain words. */
export function plainVideoEditFailure(raw: string): string {
  return raw === VIDEO_EDIT_REFUSED_MESSAGE ? VIDEO_EDIT_REFUSED_MESSAGE : VIDEO_EDIT_FAILED_MESSAGE;
}

/** Stored on `generations.inputs_snapshot.videoEdit`, carried onto the version's `inputs_used`. */
export type VideoEditRecord = {
  baseVersionId: string;
  rootVersionId: string;
  instruction: string;
  editPrompt: string;
  referenceNodeIds: string[];
  referenceUrls: string[];
  resolution: VideoEditResolution;
  /** Absent on edits made before the model choice (D484); those ran on Omni 1.1. */
  modelId?: VideoEditModelId;
};

/** The panel's last choice, kept on the node (`nodes.data.videoEdit`). null ids = use the take's own. */
export type VideoEditNodeState = {
  instruction: string;
  referenceNodeIds: string[] | null;
  /** Absent until the operator picks one: the take's own (editResolutionForTake). */
  resolution?: VideoEditResolution;
  /** Absent until the operator picks one: the default model. */
  modelId?: VideoEditModelId;
};

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

export function readVideoEdit(value: unknown): VideoEditRecord | null {
  const v = value as Record<string, unknown> | null;
  if (!v || typeof v !== "object") return null;
  const keys = ["baseVersionId", "rootVersionId", "instruction", "editPrompt"] as const;
  if (!keys.every((k) => typeof v[k] === "string")) return null;
  if (!isStrings(v.referenceNodeIds) || !isStrings(v.referenceUrls)) return null;
  if (!VIDEO_EDIT_RESOLUTIONS.includes(v.resolution as VideoEditResolution)) return null;
  return {
    baseVersionId: v.baseVersionId as string,
    rootVersionId: v.rootVersionId as string,
    instruction: v.instruction as string,
    editPrompt: v.editPrompt as string,
    referenceNodeIds: v.referenceNodeIds,
    referenceUrls: v.referenceUrls,
    resolution: v.resolution as VideoEditResolution,
    ...(isVideoEditModelId(v.modelId) ? { modelId: v.modelId } : {}),
  };
}

/**
 * The one price both the panel's estimate and the route's reservation use. D551 — Omni also
 * bills the take itself as input (as many tokens as the output) and any reference images.
 * D557 — priced from the model's price row; null until it is known or when it has no price.
 */
export function videoEditEstimateCredits(
  price: AiModelPrice | null,
  durationSeconds: number,
  resolution: VideoEditResolution,
  referenceImages: number,
  settings: CreditSettings | null,
): number | null {
  if (!price) return null;
  // D651 — a fal model with no edit price is never charged its generation rate: an edit costs more.
  if (!isOmniEditModel(price.modelId) && videoEditSecondsUsd(price, durationSeconds, resolution) === null) return null;
  const usd = videoEstimateUsd(price, {
    durationSeconds, audioEnabled: true, resolution, images: referenceImages, editInputSeconds: durationSeconds,
  });
  return usd === null || !settings ? null : creditsFromUsd(usd, settings);
}

export function videoEditGate(videos: VideoModels, a: {
  sourceId: string | null;
  instruction: string;
  durationSeconds: number;
  /** The resolution the take was made at, as recorded on it. */
  takeResolution?: unknown;
  referenceCount: number;
  modelId: VideoEditModelId;
  running: boolean;
  locked: string | null;
  submitting: boolean;
}): { ok: true } | { ok: false; reason: string } {
  const limits = videoEditLimitsFor(videos, a.modelId);
  if (a.locked) return { ok: false, reason: a.locked };
  if (!a.sourceId) return { ok: false, reason: "Generate a take first." };
  if (a.running) return { ok: false, reason: "Wait for the current job to finish." };
  if (!a.instruction.trim()) return { ok: false, reason: "Describe the change first." };
  const refusal = videoEditTakeRefusal(videos, a.modelId, { durationSeconds: a.durationSeconds, resolution: a.takeResolution });
  if (refusal) return { ok: false, reason: refusal };
  if (a.referenceCount > limits.maxReferences) return { ok: false, reason: videoEditTooManyReferencesMessage(videos, a.modelId) };
  if (a.submitting) return { ok: false, reason: "Starting…" };
  return { ok: true };
}
