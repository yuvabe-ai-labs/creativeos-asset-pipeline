import { JOB_LIVE_STATUSES } from "@/lib/jobs/types";
import type { StatusLine } from "@/lib/journey/thread/schema";
import { PULL_FAILED, PULL_NOT_A_LINK, PULL_STEPS, REEL_PULL_STEPS } from "../constants";
import { parseConceptLink, type PullFrom } from "./link";
import type { ConceptForm } from "../schema";
import type { PulledClip, PullStatus } from "./types";

// What the concept page shows of a pull, and of what it brought back. Pure.

/** The steps of a pull from each place. An upload is only measured. */
const STEPS: Record<PullFrom, ReadonlyArray<{ now: string; done: string }>> = { pin: PULL_STEPS, reel: REEL_PULL_STEPS, upload: PULL_STEPS.slice(-1) };

/** The lines for a pull: finished steps stay, the current one moves. Which steps they are comes
 *  from the pull itself (`status.from`), so a page opened again mid-pull shows the right ones. */
export function pullLines(status: PullStatus | undefined): StatusLine[] {
  if (!status) return [{ text: "Starting…", state: "running" }];
  const steps = STEPS[status.from] ?? STEPS.pin; // a status from before `from` existed was a pin's or an upload's
  if (status.status === "failed") return [{ text: status.error ?? PULL_FAILED, state: "failed" }];
  if (status.status === "succeeded") return steps.map((s): StatusLine => ({ text: s.done, state: "done" }));
  const at = steps.findIndex((s) => s.now === status.phase);
  if (at < 0) return [{ text: status.phase || "Starting…", state: "running" }];
  return [
    ...steps.slice(0, at).map((s): StatusLine => ({ text: s.done, state: "done" })),
    { text: steps[at].now, state: "running" },
  ];
}

/** "3 and 6", "1.5, 4 and 9.2". */
const listed = (ns: readonly number[]) => (ns.length < 2 ? ns.join("") : `${ns.slice(0, -1).join(", ")} and ${ns[ns.length - 1]}`);

/** What the admin checks before the reading starts. The pin's title and description are shown
 *  but not used (`unused`): the reading works from the video alone. */
export function pulledFacts(pulled: PulledClip): Array<{ label: string; value: string; unused?: true }> {
  const facts: Array<{ label: string; value: string; unused?: true }> = [];
  const { source, measured } = pulled;
  if (source) {
    if (source.title) facts.push({ label: "Title", value: source.title, unused: true });
    if (source.description) facts.push({ label: "Description", value: source.description, unused: true });
    if (source.by) facts.push({ label: "Posted by", value: source.by });
    facts.push({ label: "From", value: source.url });
  }
  if (!measured) return [...facts, { label: "Length", value: "Couldn't measure this video" }];
  const shots = measured.cuts.length === 0 ? "1, with no cuts" : `${measured.cuts.length + 1}, cutting at ${listed(measured.cuts)} s`;
  return [...facts, { label: "Length", value: `${measured.lengthSeconds} s` }, { label: "Shots", value: shots }];
}

/** The sentence for text that is not a pin link or an Instagram reel link, or null when it is one. */
export const linkProblem = (text: string): string | null => (parseConceptLink(text) ? null : PULL_NOT_A_LINK);

/** What Get the video does with the typed text: sends it (trimmed) when it is a pin link or an
 *  Instagram reel link and returns null, else sends nothing and returns the sentence to show. */
export function submitLink(text: string, onLink: (url: string) => void): string | null {
  const problem = linkProblem(text);
  if (!problem) onLink(text.trim());
  return problem;
}

/** What a pasted link asks the server for: a pin's video or a reel's. Null when it is neither. */
export function linkPullInput(text: string): { pinUrl: string } | { instagramUrl: string } | null {
  const link = parseConceptLink(text);
  if (!link) return null;
  return link.from === "pin" ? { pinUrl: text.trim() } : { instagramUrl: link.url.href };
}

export const isPullLive = (status: PullStatus | undefined) => !status || JOB_LIVE_STATUSES.has(status.status);

/** Whether a pull is under way. A start still waiting for its answer always is, whatever an
 *  earlier pull brought back or how it ended; a followed pull is while it is live and has brought
 *  nothing back. */
export function isPulling({ starting, failed, pulled, following, live }: {
  starting: boolean;
  failed: boolean;
  pulled: PulledClip | null;
  following: boolean;
  live: boolean;
}): boolean {
  return starting || (!failed && pulled === null && following && live);
}

type Video = Pick<ConceptForm, "clipUrl" | "source">;

// A video enters the form with the draft read from it, or by the admin's own choice: Fill it in by
// hand, or Read this video on a concept that has no video yet. Keep the form leaves the form, its
// video included, as it was. The functions below are each of those steps.

/** The video the page plays and describes: one awaiting its check while there is one, else the one
 *  being read while a reading runs, else the form's. Looking never changes the form. */
export function shownVideo({ form, pulled, reading }: { form: Video; pulled: PulledClip | null; reading: Video | null }): Video {
  if (pulled) return confirmedVideo(pulled);
  if (reading?.clipUrl) return { clipUrl: reading.clipUrl, source: reading.source };
  return { clipUrl: form.clipUrl, source: form.source };
}

/** A pulled video's address and source, as the admin confirmed it (Read this video, or Fill it in by
 *  hand). Use another video leaves the form alone. */
export const confirmedVideo = (pulled: PulledClip): Video => ({ clipUrl: pulled.clipUrl, source: pulled.source });

/** The form's video once Read this video is pressed. A form with no video (a new concept) takes the
 *  one being read, so a failed reading still leaves it to fill in by hand and save. A form with a
 *  video keeps it: the new one comes in only with the draft read from it (videoWithDraft). */
export const videoOnRead = ({ form, read }: { form: Video; read: Video }): Video =>
  form.clipUrl ? { clipUrl: form.clipUrl, source: form.source } : { clipUrl: read.clipUrl, source: read.source };

/** The form's video once a draft lands in it: the video the draft was read from, or the form's own
 *  when the reading does not know its video. */
export const videoWithDraft = ({ form, from }: { form: Video; from: Video }): Video =>
  from.clipUrl ? { clipUrl: from.clipUrl, source: from.source } : { clipUrl: form.clipUrl, source: form.source };

/** What Try again reads after a reading failed: that reading's own video, else the form's. */
export const retriedVideo = ({ form, reading }: { form: Video; reading: Video | null }): Video =>
  reading?.clipUrl ? { clipUrl: reading.clipUrl, source: reading.source } : { clipUrl: form.clipUrl, source: form.source };
