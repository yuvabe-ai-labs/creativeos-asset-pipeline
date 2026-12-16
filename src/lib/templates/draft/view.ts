import { JOB_LIVE_STATUSES } from "@/lib/jobs/types";
import type { StatusLine } from "@/lib/journey/thread/schema";
import { DRAFT_FAILED, DRAFT_STEPS } from "../constants";
import type { ConceptForm } from "../schema";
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
  return { id: null, categoryId, name: "", idea: "", clipUrl: null, productTypes: [], onScreen: "person", sound: "voice", lengthSeconds: 20, beats: [], variables: [], active: true };
}

/** A draft replaces what it describes and leaves the rest: which concept this is, its video, the
 *  product types it suits and whether it is on. */
export function applyDraft(form: ConceptForm, draft: ConceptDraft): ConceptForm {
  const { name, idea, lengthSeconds, onScreen, sound, beats, variables } = draft;
  return { ...form, name, idea, lengthSeconds, onScreen, sound, beats, variables };
}
