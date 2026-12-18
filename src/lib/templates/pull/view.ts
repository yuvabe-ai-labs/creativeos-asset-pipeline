import { JOB_LIVE_STATUSES } from "@/lib/jobs/types";
import type { StatusLine } from "@/lib/journey/thread/schema";
import { PULL_FAILED, PULL_NOT_A_PIN, PULL_STEPS } from "../constants";
import { parsePinUrl } from "./pin";
import type { ConceptForm } from "../schema";
import type { PulledClip, PullStatus } from "./types";

// What the concept page shows of a pull, and of what it brought back. Pure.

/** The lines for a pull: finished steps stay, the current one moves. An upload is only measured,
 *  so it has no pin steps. */
export function pullLines(status: PullStatus | undefined, fromPin: boolean): StatusLine[] {
  const steps = fromPin ? PULL_STEPS : PULL_STEPS.slice(-1);
  if (!status) return [{ text: "Starting…", state: "running" }];
  if (status.status === "failed") return [{ text: status.error ?? PULL_FAILED, state: "failed" }];
  if (status.status === "succeeded") return steps.map((s): StatusLine => ({ text: s.done, state: "done" }));
  const at = steps.findIndex((s) => s.now === status.phase);
  if (at < 0) return [{ text: status.phase || "Starting…", state: "running" }];
  return [
    ...steps.slice(0, at).map((s): StatusLine => ({ text: s.done, state: "done" })),
    { text: steps[at].now, state: "running" },
  ];
}

export const isPullLive = (status: PullStatus | undefined) => !status || JOB_LIVE_STATUSES.has(status.status);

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

/** The sentence for text that is not a pin link, or null when it is one. */
export const pinLinkProblem = (text: string): string | null => (parsePinUrl(text) ? null : PULL_NOT_A_PIN);

/** What Get the video does with the typed text: sends it (trimmed) when it is a pin link and returns
 *  null, else sends nothing and returns the sentence to show. */
export function submitPinLink(text: string, onLink: (url: string) => void): string | null {
  const problem = pinLinkProblem(text);
  if (!problem) onLink(text.trim());
  return problem;
}

type Video = Pick<ConceptForm, "clipUrl" | "source">;

/** The video the page plays and describes: one awaiting its check while there is one, else the form's.
 *  Looking never changes the form. */
export const shownVideo = ({ form, pulled }: { form: Video; pulled: PulledClip | null }): Video =>
  pulled ? confirmedVideo(pulled) : { clipUrl: form.clipUrl, source: form.source };

/** The form's video and source once the admin confirms a pulled video (Read this video, or Fill it
 *  in by hand). The form takes them from nowhere else; Use another video leaves the form alone. */
export const confirmedVideo = (pulled: PulledClip): Video => ({ clipUrl: pulled.clipUrl, source: pulled.source });
