import "server-only";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import type { RecordFor } from "@/lib/generations/record-for";
import { generateStructured } from "@/lib/image-analysis/gemini";
import { framesEvery, measureVideoFile } from "@/lib/media/ffmpeg";
import { REEL_LOOK_ASK, REEL_LOOK_SYSTEM, rawLookSchema, reelLookPrompt } from "@/prompts/reel-look";
import { FRAME, PLACE, cleanLook } from "../../../../public/reel-finish/place.mjs";
import type { ClipLook } from "../schema";

// Looking at a reel's clip (D738): where it cuts (ffmpeg), and where the product, its label and
// any face are in a frame taken every half second (a model, one small request a frame). The model
// only finds: everything it answers goes through cleanLook before it is kept or used. The run keeps
// the look on the finish, so a clip is looked at once.

/** A frame is taken this often. Seconds. */
export const LOOK_EVERY_SECONDS = 0.5;
/** How many frames are asked about at the same time. */
export const LOOK_AT_ONCE = 8;
/** A request about one frame that has not answered by now is a frame that failed. */
export const LOOK_FRAME_TIMEOUT_MS = 20_000;
/** Each of the two ffmpeg runs is stopped after this long. */
export const LOOK_FFMPEG_TIMEOUT_MS = 60_000;

type Deps = {
  ask?: typeof generateStructured;
  measure?: typeof measureVideoFile;
  frames?: typeof framesEvery;
  read?: (file: string) => Promise<Buffer>;
  /** LOOK_FRAME_TIMEOUT_MS, shortened by the tests. */
  frameTimeoutMs?: number;
};

/** `work`, or a rejection once `ms` have passed: a request that stalls must not hold the finish (the
 *  task has 15 minutes, and a finish never fails because of the look). */
function within<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** A model's box, `[ymin, xmin, ymax, xmax]` in thousandths of the frame, as pixels. Null when it is not a box. */
function toPixels(found: unknown): { kind: unknown; x: number; y: number; w: number; h: number } | null {
  const box = (found as { box_2d?: unknown } | null)?.box_2d;
  if (!Array.isArray(box) || box.length !== 4 || !box.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const [top, left, bottom, right] = box as number[];
  if (bottom <= top || right <= left) return null;
  const px = (n: number, side: number) => Math.round((n * side) / 1000);
  return { kind: (found as { kind?: unknown }).kind, x: px(left, FRAME.width), y: px(top, FRAME.height), w: px(right - left, FRAME.width), h: px(bottom - top, FRAME.height) };
}

/** Where the clip cuts and what is in it. Each request's cost is recorded for `recordFor` and
 *  charged to nobody. Throws when the clip cannot be measured, when no frame can be taken, or when
 *  more than half the frames could not be asked about: the run decides what that means. A frame
 *  whose own request fails, or does not answer in time, is a frame with nothing found. Every wait
 *  here has a limit, so the whole look is over in a few minutes at worst. */
export async function findLook(
  args: { clipFile: string; dir: string; product: string; recordFor?: RecordFor },
  deps: Deps = {},
): Promise<ClipLook> {
  const ask = deps.ask ?? generateStructured;
  const read = deps.read ?? ((file: string) => readFile(file));
  const frameTimeoutMs = deps.frameTimeoutMs ?? LOOK_FRAME_TIMEOUT_MS;
  const { cuts } = await (deps.measure ?? measureVideoFile)(args.clipFile, LOOK_FFMPEG_TIMEOUT_MS);
  const frameDir = path.join(args.dir, "look");
  try {
    // No more frames than a look keeps: what cleanLook would drop is never paid for.
    const shots = (await (deps.frames ?? framesEvery)(args.clipFile, frameDir, LOOK_EVERY_SECONDS, LOOK_FFMPEG_TIMEOUT_MS)).slice(0, PLACE.maxFrames);
    if (shots.length === 0) throw new Error("no frame could be taken from the clip");
    const system = REEL_LOOK_SYSTEM(args.product);
    const one = async (shot: { t: number; file: string }) => {
      const raw: unknown = await within(ask({
        model: reelLookPrompt.model, system, schema: rawLookSchema, recordFor: args.recordFor,
        parts: [{ inlineData: { mimeType: "image/jpeg", data: (await read(shot.file)).toString("base64") } }, { text: REEL_LOOK_ASK }],
      }), frameTimeoutMs);
      const found = (raw as { found?: unknown } | null)?.found;
      return { t: shot.t, found: (Array.isArray(found) ? found : []).flatMap((f) => toPixels(f) ?? []) };
    };
    const frames: Array<{ t: number; found: unknown[] }> = [];
    let failed = 0;
    for (let i = 0; i < shots.length; i += LOOK_AT_ONCE) {
      const batch = shots.slice(i, i + LOOK_AT_ONCE);
      const answers = await Promise.allSettled(batch.map(one));
      answers.forEach((a, n) => {
        if (a.status === "rejected") failed++;
        frames.push(a.status === "fulfilled" ? a.value : { t: batch[n].t, found: [] });
      });
    }
    if (failed * 2 > shots.length) throw new Error(`${failed} of ${shots.length} frames could not be looked at`);
    return cleanLook({ cuts, frames });
  } finally {
    await rm(frameDir, { recursive: true, force: true }).catch(() => {});
  }
}
