/** One line per step of making a clip, under one word to search the server log for: `[reel-clip]`.
 *  Ids, the model and counts only: never a prompt, a picture's address or a person's email.
 *  Steps 1 to 5 are the press (the app's own log); 6 to 9 are the result coming back to the video
 *  webhook. Between 5 and 6 the background task `video-generate` is at work: its own log is in
 *  Trigger.dev, under the run id step 5 prints. */
export function logClip(step: string, data: Record<string, unknown> = {}): void {
  console.log("[reel-clip]", step, data);
}
