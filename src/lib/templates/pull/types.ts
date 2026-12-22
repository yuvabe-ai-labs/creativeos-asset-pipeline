import type { JobStatus } from "@/lib/jobs/types";
import type { ConceptSource, VideoMeasure } from "../schema";

// Getting a concept's video (spec §4). Pure: the browser and the server both use these.

/** A pin link to fetch, or a video already uploaded to this app that is only measured. */
export type PullJobInput = { pinUrl: string } | { clipUrl: string };

/** The stored video, where it came from (null for an upload) and its measured length and cuts
 *  (null when ffmpeg could not measure it). */
export type PulledClip = { clipUrl: string; source: ConceptSource | null; measured: VideoMeasure | null };

/** What the concept page polls. `phase` is the line saying what the pull is doing now. */
export type PullStatus = { status: JobStatus; phase: string | null; error: string | null; pulled: PulledClip | null };
