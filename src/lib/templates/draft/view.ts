import { JOB_LIVE_STATUSES } from "@/lib/jobs/types";
import type { StatusLine } from "@/lib/journey/thread/schema";
import { DRAFT_FAILED, DRAFT_STEPS, TEMPLATE_CLIP_EXTENSIONS, TEMPLATE_CLIP_MAX_LABEL, TEMPLATE_CLIP_MAX_SIZE } from "../constants";
import { ConceptFormSchema, LIMITS, type ConceptBeat, type ConceptForm } from "../schema";
import type { ConceptDraft } from "./clean";
import type { DraftStatus } from "./types";

// What the concept page shows of a reading, and how a draft lands in its form. Pure.

/** The lines for a reading: finished steps stay, the current one moves. There is a line from the
 *  first moment (the upload's percent, then "Starting…" until the job answers). */
export function draftLines(status: DraftStatus | undefined, uploadPercent: number | null): StatusLine[] {
  if (uploadPercent !== null) return [{ text: `Uploading the video… ${uploadPercent}%`, state: "running" }];
  if (!status) return [{ text: "Starting…", state: "running" }];
  if (status.status === "failed") return [{ text: status.error ?? DRAFT_FAILED, state: "failed" }];
  if (status.status === "succeeded") return [{ text: "Draft ready. Check it and save.", state: "done" }];
  const at = DRAFT_STEPS.findIndex((s) => s.now === status.phase);
  if (at < 0) return [{ text: status.phase || "Starting…", state: "running" }];
  return [
    ...DRAFT_STEPS.slice(0, at).map((s): StatusLine => ({ text: s.done, state: "done" })),
    { text: DRAFT_STEPS[at].now, state: "running" },
  ];
}

export const isDraftLive = (status: DraftStatus | undefined) => !status || JOB_LIVE_STATUSES.has(status.status);

export function emptyConceptForm(categoryId: string): ConceptForm {
  return {
    id: null, categoryId, name: "", idea: "", cameraStory: "", feel: "", clipUrl: null, source: null, productTypes: [],
    onScreen: "person", sound: "voice", lengthSeconds: 20, beats: [], leftOut: [], active: true,
  };
}

/** A draft replaces what it describes and leaves the rest: which concept this is, its video and
 *  its source, the product types it suits and whether it is on. */
export function applyDraft(form: ConceptForm, draft: ConceptDraft): ConceptForm {
  const { name, idea, cameraStory, feel, lengthSeconds, onScreen, sound, leftOut } = draft;
  // A draft made before a shot said what happens has no such line: it opens empty.
  const beats = draft.beats.map((b) => ({ ...b, happens: b.happens ?? "" }));
  return { ...form, name, idea, cameraStory, feel, lengthSeconds, onScreen, sound, beats, leftOut };
}

/** The form without its video and where that came from: a pulled video sets both before the reading starts. */
const sansVideo = (f: ConceptForm) => JSON.stringify({ ...f, clipUrl: null, source: null });

/** Whether a finished draft goes straight into the form, or is offered first. It goes straight in
 *  only where nobody's work is lost: this page asked for it and the form is as it was then
 *  (`startedFrom`), or a new concept's page was opened again and its form is untouched. A saved
 *  concept's page that did not ask (an old `?job=` address) is always asked. */
export function draftLandsAtOnce({ form, startedFrom, baseline, isNew }: {
  form: ConceptForm;
  /** The form when this page started the reading; null when it did not start it. */
  startedFrom: ConceptForm | null;
  baseline: ConceptForm;
  isNew: boolean;
}): boolean {
  if (startedFrom) return sansVideo(form) === sansVideo(startedFrom);
  return isNew && sansVideo(form) === sansVideo(baseline);
}

/** Whether the "Drafting the concept" card shows. Once a draft is in the form it steps aside,
 *  unless the newest try failed: a failure is never silent. */
export function showsDraftCard({ hasLines, drafted, formShown, failed }: { hasLines: boolean; drafted: boolean; formShown: boolean; failed: boolean }): boolean {
  return hasLines && (failed || !(drafted && formShown));
}

/** The line above a drafted concept's shots: what the app measured, or that it couldn't. */
export function measuredLine(measured: ConceptDraft["measured"]): string {
  if (!measured) return "Couldn't measure this video, so the times are the app's best guess. Check them against the video.";
  return `Measured: ${measured.lengthSeconds} s, ${measured.shots} ${measured.shots === 1 ? "shot" : "shots"}.`;
}

/** What a drafted concept says when its video has more shots than a concept holds; null when it has not. */
export function leftOutShotsLine(count: number): string | null {
  if (count <= 0) return null;
  const left = count === 1 ? "1 repeated shot from the middle was" : `${count} repeated shots from the middle were`;
  return `This video has more shots than a concept holds (${LIMITS.beats}). ${left} left out; the last shot is kept.`;
}

/** Why a chosen file can't be a concept's video, or null. The sign route checks the same again. */
export function clipProblem(file: { name: string; size: number }): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!(TEMPLATE_CLIP_EXTENSIONS as readonly string[]).includes(ext)) return "Upload a video: mp4, mov or webm.";
  if (file.size > TEMPLATE_CLIP_MAX_SIZE) return `That video is over ${TEMPLATE_CLIP_MAX_LABEL}. Upload a shorter or smaller one.`;
  return null;
}

/** "1:05". The whole seconds are rounded first, so 59.6 s reads "1:00", never "0:60". */
function clock(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** A shot's span in the video, like "0:00–0:03": from its start to the next shot's start, or the end. "" when it has no time. */
export function shotTime(beats: readonly ConceptBeat[], i: number, lengthSeconds: number): string {
  const at = beats[i]?.at;
  if (at == null) return "";
  return `${clock(at)}–${clock(beats[i + 1]?.at ?? lengthSeconds)}`;
}

/** A sentence when the video is filmed in more than one place (a reel uses one), else null. */
export function placesWarning(places: readonly string[]): string | null {
  if (places.length < 2) return null;
  return `This video uses ${places.length} places: ${places.join(", ")}. A reel uses one, so check the shots still make sense in one place.`;
}

/** Why the form can't be saved yet: the first message of the schema, or null. */
export function conceptSaveProblem(form: ConceptForm): string | null {
  const parsed = ConceptFormSchema.safeParse(form);
  return parsed.success ? null : parsed.error.issues[0].message;
}
