// Reel templates (D649–D653): the values the admin, the routes and the background task share.

export const TEMPLATES_PAGE = "/admin/templates";

/** A concept's video. 20 MB is the app's proven limit for sending a video to Gemini inline. */
export const TEMPLATE_CLIP_EXTENSIONS = ["mp4", "mov", "webm"] as const;
export const TEMPLATE_CLIP_MAX_SIZE = 20 * 1024 * 1024;
export const TEMPLATE_CLIP_MAX_LABEL = "20 MB";

/** One constant on purpose: which Gemini model reads the video is still open (spec §12). */
export const TEMPLATE_DRAFT_MODEL = "gemini-3.8-flash";
export const TEMPLATE_DRAFT_JOB_KIND = "template-concept-draft";

/** What reading a video does, in order. `now` is the job's line while the step runs; `done` is
 *  what the form shows once a later step has started. */
export const DRAFT_STEPS = [
  { now: "Opening the video…", done: "Opened the video" },
  { now: "Measuring the cuts…", done: "Measured the cuts" },
  { now: "Watching the video…", done: "Watched the video" },
  { now: "Writing the draft…", done: "Wrote the draft" },
] as const;

export const DRAFT_FAILED = "Couldn't read the video. Fill the concept in by hand, or try again.";
