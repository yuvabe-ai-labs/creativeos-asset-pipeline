import type { JobStatus } from "@/lib/jobs/types";
import type { ConceptSource, VideoMeasure } from "../schema";
import type { PullFrom } from "./link";

// Getting a concept's video (spec §4). Pure: the browser and the server both use these.

/** A pin link or an Instagram reel link to fetch, or a video already uploaded to this app that is only measured. */
export type PullJobInput = { pinUrl: string } | { instagramUrl: string } | { clipUrl: string };

/** Which of the three a job is. */
export const pullFrom = (input: PullJobInput): PullFrom => ("pinUrl" in input ? "pin" : "instagramUrl" in input ? "reel" : "upload");

/** The stored video, where it came from (null for an upload) and its measured length and cuts
 *  (null when ffmpeg could not measure it). */
export type PulledClip = { clipUrl: string; source: ConceptSource | null; measured: VideoMeasure | null };

/** What the concept page polls. `from` is where the video comes from, which decides the steps
 *  shown; `phase` is the line saying what the pull is doing now. */
export type PullStatus = { from: PullFrom; status: JobStatus; phase: string | null; error: string | null; pulled: PulledClip | null };
