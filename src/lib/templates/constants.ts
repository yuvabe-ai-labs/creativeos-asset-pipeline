// Reel templates (D657–D661): the values the admin, the routes and the background task share.

export const TEMPLATES_PAGE = "/admin/templates";

/** A concept's video. 20 MB is the app's proven limit for sending a video to Gemini inline. */
export const TEMPLATE_CLIP_EXTENSIONS = ["mp4", "mov", "webm"] as const;
export const TEMPLATE_CLIP_MAX_SIZE = 20 * 1024 * 1024;
export const TEMPLATE_CLIP_MAX_LABEL = "20 MB";

/** One constant on purpose: which Gemini model reads the video is still open (spec §12). */
export const TEMPLATE_DRAFT_MODEL = "gemini-3.8-flash";
/** How many frames a second of a concept's video the model is shown. Gemini looks at one a second unless
 *  asked for more (the SDK allows up to 24). A 9.4 s reel of 13 shots read at one had most of its shots
 *  described wrong; at five, every shot was right. A 60 s video is then about 300 frames. */
export const TEMPLATE_DRAFT_FPS = 5;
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

/** Getting a concept's video (spec §4): from a pin link, an Instagram reel link (D741), or an upload
 *  that is only measured. The admin confirms what came back before the reading starts. A pin and an
 *  upload cost nothing; a reel is one paid provider run. */
export const TEMPLATE_PULL_JOB_KIND = "template-clip-pull";
export const PULL_STEPS = [
  { now: "Opening the pin…", done: "Opened the pin" },
  { now: "Getting the video…", done: "Got the video from the pin" },
  { now: "Measuring the cuts…", done: "Measured the cuts" },
] as const;
/** The same three steps for an Instagram reel. */
export const REEL_PULL_STEPS = [
  { now: "Opening the reel…", done: "Opened the reel" },
  { now: "Getting the video…", done: "Got the video from the reel" },
  PULL_STEPS[2],
] as const;

export const PULL_NOT_A_LINK = "Paste a link to a Pinterest pin or an Instagram reel.";
export const PULL_UNREACHABLE = "Couldn't open that pin. It may be private or removed. Upload the video instead.";
export const PULL_NO_VIDEO = "That pin has no video we can get. Upload the video instead.";
export const PULL_TOO_BIG = `That pin's video is over ${TEMPLATE_CLIP_MAX_LABEL}. Upload a shorter one.`;
export const PULL_REEL_UNREACHABLE = "Couldn't open that reel. It may be private or removed. Upload the video instead.";
export const PULL_REEL_NO_VIDEO = "That post has no video we can get. Upload the video instead.";
export const PULL_REEL_TOO_BIG = `That reel's video is over ${TEMPLATE_CLIP_MAX_LABEL}. Upload a shorter one.`;
export const PULL_FAILED = "Couldn't get the video. Try again, or upload it.";
