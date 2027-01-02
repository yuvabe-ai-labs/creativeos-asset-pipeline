// D282 — thin ffmpeg wrappers for the video-voice-change task. Buffers in, buffers out; temp
// files live in a per-call directory that is always removed.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

function ffmpegBin(): string {
  // Set by Trigger.dev's ffmpeg build extension in deployed tasks.
  return process.env.FFMPEG_PATH ?? "ffmpeg";
}

/** Kills `proc` after `timeoutMs` (when given) and reports it; returns the clear-up. */
function killAfter(proc: ChildProcess, timeoutMs: number | undefined, onTimeout: () => void): () => void {
  if (!timeoutMs) return () => {};
  const timer = setTimeout(() => {
    proc.kill("SIGKILL");
    onTimeout();
  }, timeoutMs);
  return () => clearTimeout(timer);
}

function run(args: string[], opts: { timeoutMs?: number } = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegBin(), ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    const clear = killAfter(proc, opts.timeoutMs, () => reject(new Error(`ffmpeg took over ${opts.timeoutMs} ms`)));
    proc.on("close", clear);
    let stderr = "";
    proc.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-2000);
    });
    proc.on("error", (e) => reject(new Error(`ffmpeg could not start: ${e.message}`)));
    proc.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with ${code}: ${stderr.trim()}`));
    });
  });
}

async function inTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), "revoice-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The video's first audio stream as MP3. Rejects when the video has no audio. */
export async function extractAudio(video: Buffer): Promise<Buffer> {
  return inTempDir(async (dir) => {
    const input = path.join(dir, "in.mp4");
    const output = path.join(dir, "audio.mp3");
    await writeFile(input, video);
    await run(["-i", input, "-map", "0:a:0", "-vn", "-c:a", "libmp3lame", "-q:a", "2", output]);
    return readFile(output);
  });
}

/** Everything ffmpeg wrote to stderr, whatever its exit code: for the calls that read what it
 *  prints (its input probe, showinfo) where `run`'s `-loglevel error` would hide it. */
function stderrOf(args: string[], opts: { timeoutMs?: number } = {}): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const proc = spawn(ffmpegBin(), ["-hide_banner", ...args], { stdio: ["ignore", "ignore", "pipe"] });
    const clear = killAfter(proc, opts.timeoutMs, () => reject(new Error(`ffmpeg took over ${opts.timeoutMs} ms`)));
    proc.on("close", clear);
    let out = "";
    proc.stderr.on("data", (d: Buffer) => { out += d.toString(); });
    proc.on("error", (e) => reject(new Error(`ffmpeg could not start: ${e.message}`)));
    proc.on("close", () => resolve(out));
  });
}

/** Duration of an audio/video buffer in seconds, from ffmpeg's own input probe. */
export async function probeDurationSeconds(media: Buffer, ext: string): Promise<number> {
  return inTempDir(async (dir) => {
    const input = path.join(dir, `in.${ext}`);
    await writeFile(input, media);
    const stderr = await stderrOf(["-i", input]); // exits non-zero (no output file) — the probe text is what we want
    const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
    if (!m) throw new Error("ffmpeg could not read the media duration");
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  });
}

/** The same picture (stream-copied) with `audio` as its only audio track. */
/** `audioExt` names the audio file so ffmpeg reads it by its real format (the dub arrives as WAV). */
export async function replaceAudio(video: Buffer, audio: Buffer, audioExt: "mp3" | "wav" = "mp3"): Promise<Buffer> {
  return inTempDir(async (dir) => {
    const videoIn = path.join(dir, "in.mp4");
    const audioIn = path.join(dir, `voice.${audioExt}`);
    const output = path.join(dir, "out.mp4");
    await writeFile(videoIn, video);
    await writeFile(audioIn, audio);
    await run([
      "-i", videoIn,
      "-i", audioIn,
      "-map", "0:v:0",
      "-map", "1:a:0",
      "-c:v", "copy",
      "-c:a", "aac",
      "-b:a", "192k",
      // D282 review fix — the voiced audio can come back shorter than the source (ElevenLabs
      // speech-to-speech doesn't guarantee matching duration). Without padding, `-shortest` cut
      // the OUTPUT to the shorter of the two streams, truncating the video itself. `apad` pads
      // the audio with silence so the video's own (copied, untouched) length always wins;
      // `-shortest` is kept as the safety net for the reverse case (voiced audio longer).
      "-af", "apad",
      "-shortest",
      "-movflags", "+faststart",
      output,
    ]);
    return readFile(output);
  });
}

/**
 * D296 — the clip's voice as a mono mp3, the shape Seedance accepts as `reference_audio`
 * (mp3 or wav, 2–30 s).
 *
 * The flags are the former UGC bench's (removed; it lived in `src/lib/ugc/voice.ts`), where this shape was proven
 * against the vendor: mono, 24 kHz, 96 kbps, truncated to the vendor's ceiling. What differs is
 * only the runner — `FFMPEG_PATH` as everywhere else in this file, rather than the bench's
 * `ffmpeg-static`, because this runs inside a Trigger.dev task.
 *
 * Deliberately NOT merged with `extractAudio` above: that one preserves the source's channels
 * and rate because its output is put straight back onto the same picture, where re-sampling to
 * mono would be a loss for no reason.
 */
export async function extractVoiceReference(video: Buffer, maxSeconds: number): Promise<Buffer> {
  return inTempDir(async (dir) => {
    const input = path.join(dir, "in.mp4");
    const output = path.join(dir, "voice.mp3");
    await writeFile(input, video);
    await run([
      "-i", input,
      "-map", "0:a:0",
      "-vn",
      "-ac", "1",
      "-ar", "24000",
      "-b:a", "96k",
      "-t", String(maxSeconds),
      output,
    ]);
    return readFile(output);
  });
}

/** D417 — runs ffmpeg in `cwd` and reports how many seconds of output it has written, from
 *  `-progress pipe:1` (the args must ask for it). Rejects with the tail of stderr on failure. */
export function runFfmpegWithProgress(args: string[], cwd: string, onProgress: (seconds: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegBin(), args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    let pending = "";
    proc.stdout.on("data", (d: Buffer) => {
      pending += d.toString();
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) {
        const m = /^out_time_us=(\d+)/.exec(line.trim());
        if (m) onProgress(Number(m[1]) / 1e6);
      }
    });
    proc.stderr.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-4000);
    });
    proc.on("error", (e) => reject(new Error(`ffmpeg could not start: ${e.message}`)));
    proc.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}: ${stderr.trim()}`))));
  });
}

/** D417 — whether this ffmpeg can burn captions in (built with libass). */
export function ffmpegCanBurnSubtitles(): Promise<boolean> {
  return new Promise((resolve) => {
    const proc = spawn(ffmpegBin(), ["-hide_banner", "-filters"], { stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    proc.stdout.on("data", (d: Buffer) => (out += d.toString()));
    proc.on("error", () => resolve(false));
    proc.on("close", () => resolve(/\sass\s+V->V/.test(out)));
  });
}

// ── A video's length and cuts (D661) ─────────────────────────────────────────────────────
// A model asked to describe a reel merges shots and drifts on times; told the measured length and
// cuts, it puts every beat on a cut. Found on one reel, so the two values are constants.

/** A frame is a cut when ffmpeg's scene score against the frame before it is above this. */
const CUT_SCENE_SCORE = 0.25;
/** A "cut" this early is the first frame settling, not a new shot. */
const CUT_IGNORE_BEFORE_SECONDS = 0.3;

const oneDecimal = (n: number) => Math.round(n * 10) / 10;
const toDecimals = (n: number, decimals: number) => Math.round(n * 10 ** decimals) / 10 ** decimals;
/** Two cut times closer than this are one cut seen on two frames running. Rounding to one decimal
 *  merges most of them by itself; finer times need it said. */
const SAME_CUT_SECONDS = 0.1;

/** Length and cut times (seconds, one decimal, ascending) from ffmpeg's showinfo output, or null
 *  when the output has no Duration line (not a video ffmpeg could open). `cutDecimals`: the cuts to
 *  more decimals (transitions keep three, D739); the length is always one. */
export function parseVideoMeasure(stderr: string, cutDecimals = 1): { lengthSeconds: number; cuts: number[] } | null {
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  if (!m) return null;
  const lengthSeconds = oneDecimal(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
  const cuts = [...stderr.matchAll(/pts_time:(\d+(?:\.\d+)?)/g)]
    .map((c) => toDecimals(Number(c[1]), cutDecimals))
    .filter((s) => s > CUT_IGNORE_BEFORE_SECONDS);
  const sorted = [...new Set(cuts)].sort((a, b) => a - b);
  if (cutDecimals <= 1) return { lengthSeconds, cuts: sorted };
  const apart = sorted.filter((cut, i) => i === 0 || cut - sorted[i - 1] >= SAME_CUT_SECONDS);
  return { lengthSeconds, cuts: apart };
}

/** Measures a video file in one ffmpeg run (the Trigger.dev image has no ffprobe, so the length
 *  comes from the same run as the cuts). Throws when ffmpeg cannot open it. `cutDecimals` as for
 *  `parseVideoMeasure`. */
export async function measureVideoFile(file: string, timeoutMs?: number, cutDecimals = 1): Promise<{ lengthSeconds: number; cuts: number[] }> {
  const stderr = await stderrOf(["-i", file, "-vf", `select='gt(scene,${CUT_SCENE_SCORE})',showinfo`, "-an", "-f", "null", "-"], { timeoutMs });
  const measured = parseVideoMeasure(stderr, cutDecimals);
  if (!measured) throw new Error("ffmpeg could not measure the video");
  return measured;
}

/** The same, for a video held in memory. */
export async function measureVideo(video: Buffer, ext: string): Promise<{ lengthSeconds: number; cuts: number[] }> {
  return inTempDir(async (dir) => {
    const input = path.join(dir, `in.${ext}`);
    await writeFile(input, video);
    return measureVideoFile(input);
  });
}

/** Frames are made this wide for a model to look at: enough to find a face or a label, a quarter of the pixels. */
const FRAME_WIDTH = 540;

/** A frame of the video every `everySeconds`, as JPEGs in `dir` (made if it is not there), in one
 *  ffmpeg run. `t` is the frame's index times `everySeconds`, and the frame is the clip at that
 *  time: `round=up`, because ffmpeg's own rounding hands back a frame up to half a step later, which
 *  files a picture taken just before a cut under the shot after it. Throws when ffmpeg cannot read the file. */
export async function framesEvery(file: string, dir: string, everySeconds: number, timeoutMs?: number): Promise<Array<{ t: number; file: string }>> {
  await mkdir(dir, { recursive: true });
  await run(["-i", file, "-vf", `fps=${1 / everySeconds}:round=up,scale=${FRAME_WIDTH}:-2`, "-q:v", "4", path.join(dir, "frame-%05d.jpg")], { timeoutMs });
  const names = (await readdir(dir)).filter((name) => /^frame-\d+\.jpg$/.test(name)).sort();
  return names.map((name, i) => ({ t: i * everySeconds, file: path.join(dir, name) }));
}

/** ffmpeg's arguments for a video's last frame: the last second is read, and each frame is written over
 *  the one before, so the final one stays. Reading only the very end finds no frame in a clip whose
 *  sound outlasts its picture. */
export function lastFrameArgs(file: string, out: string): string[] {
  return ["-sseof", "-1", "-i", file, "-update", "1", "-q:v", "3", out];
}

/** The video's last frame as a JPEG at `out`, at its own size (the end card's ground, D742). Throws when
 *  there is none: ffmpeg can end well having written nothing. */
export async function lastFrameOf(file: string, out: string, timeoutMs?: number): Promise<void> {
  await run(lastFrameArgs(file, out), { timeoutMs });
  await stat(out);
}

// ── A concept's video from a pin (spec §4) ───────────────────────────────────────────────

/** How long one ffmpeg run for a pull may take before it is stopped. */
const PULL_FFMPEG_TIMEOUT_MS = 120_000;

/** Whether the video has a sound track, from ffmpeg's input probe ("Stream #0:1: Audio: …"). */
export async function hasAudioStream(video: Buffer, ext: string): Promise<boolean> {
  return inTempDir(async (dir) => {
    const input = path.join(dir, `in.${ext}`);
    await writeFile(input, video);
    const stderr = await stderrOf(["-i", input], { timeoutMs: PULL_FFMPEG_TIMEOUT_MS }); // exits non-zero (no output file); the probe is the answer
    return /Stream #[^\n]*Audio:/.test(stderr);
  });
}

/** Thrown by saveStream when what ffmpeg saved is over the limit; the file is never read. */
export class StreamTooBigError extends Error {
  constructor(readonly maxBytes: number) {
    super(`the saved stream is over ${maxBytes} bytes`);
  }
}

/** ffmpeg's arguments for saving a stream: https only (a playlist can't point it at a local file
 *  or plain http), picture and sound copied as they are, and writing stopped one byte past the limit. */
export function saveStreamArgs(url: string, output: string, maxBytes: number): string[] {
  return ["-protocol_whitelist", "https,tls,tcp,crypto", "-i", url, "-c", "copy", "-fs", String(maxBytes + 1), "-movflags", "+faststart", output];
}

/** The file's bytes, or StreamTooBigError without reading it when it is over `maxBytes`. */
export async function readFileWithin(file: string, maxBytes: number): Promise<Buffer> {
  const { size } = await stat(file);
  if (size > maxBytes) throw new StreamTooBigError(maxBytes);
  return readFile(file);
}

/** A stream (an .m3u8 address) saved as one mp4. The caller vets the address and every address
 *  its playlist names first. Throws StreamTooBigError when the video is over `maxBytes`. */
export async function saveStream(url: string, maxBytes: number): Promise<Buffer> {
  return inTempDir(async (dir) => {
    const output = path.join(dir, "stream.mp4");
    await run(saveStreamArgs(url, output, maxBytes), { timeoutMs: PULL_FFMPEG_TIMEOUT_MS });
    return readFileWithin(output, maxBytes);
  });
}
