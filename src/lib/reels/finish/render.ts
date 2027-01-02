import { execFile, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { promisify } from "node:util";
import { FinishNotHere } from "./errors";

// Recording the finish page into a file, and measuring a file (D723, D730). Ported from the
// worker-browser proof (C:\tmp\hyperframes-spike\worker\src\render.mjs), which ran this on a
// Trigger.dev worker. No `server-only` and no @/lib imports: only the worker runs it.

const run = promisify(execFile);
const FRAME = { width: 1080, height: 1920 };
/** How far the finished file's length may be from the clip's own, in seconds. */
const LENGTH_LIMIT = 0.15;
const TAIL = 4000;

export type Measured = { width: number; height: number; seconds: number; hasAudio: boolean };

/** The HyperFrames command, as the proof ran it: the page folder is the working directory. */
export function renderArgs(out: string): string[] {
  return ["render", ".", "-c", "index.html", "--variables-file", "vars.json", "-o", out, "--fps", "24", "--quality", "draft", "--quiet"];
}

/** HyperFrames' own command file, found at run time so the bundler never sees the package: it is
 *  installed into the worker's image (trigger.config.ts), never into the app. */
function hyperframesCli(): string {
  try {
    const require = createRequire(path.join(process.cwd(), "package.json"));
    const pkgPath = require.resolve("hyperframes/package.json");
    const bin = (JSON.parse(readFileSync(pkgPath, "utf8")) as { bin: { hyperframes: string } }).bin.hyperframes;
    return path.join(path.dirname(pkgPath), bin);
  } catch {
    throw new FinishNotHere();
  }
}

/** Records the page in `dir` into `out`. A render that fails is a result, never a throw: `tail` is
 *  the end of what HyperFrames printed. Throws FinishNotHere where HyperFrames is not installed. */
export function renderPage(args: { dir: string; out: string }): Promise<{ ok: boolean; seconds: number; tail: string }> {
  const cli = hyperframesCli();
  const env: NodeJS.ProcessEnv = { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1" };
  if (process.env.PUPPETEER_EXECUTABLE_PATH) env.HYPERFRAMES_BROWSER_PATH = process.env.PUPPETEER_EXECUTABLE_PATH;
  if (process.env.FFMPEG_PATH) env.HYPERFRAMES_FFMPEG_PATH = process.env.FFMPEG_PATH;
  const started = Date.now();
  return new Promise((resolve) => {
    let tail = "";
    const keep = (chunk: Buffer | string) => { tail = (tail + String(chunk)).slice(-TAIL); };
    const child = spawn(process.execPath, [cli, ...renderArgs(args.out)], { cwd: args.dir, env });
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const done = (ok: boolean, extra = "") => resolve({ ok, seconds: (Date.now() - started) / 1000, tail: (tail + extra).slice(-TAIL) });
    child.on("error", (err) => done(false, `\n${String(err)}`));
    child.on("close", (code) => done(code === 0));
  });
}

/** A video file's size, length and whether it has sound. */
export async function measure(file: string): Promise<Measured> {
  const { stdout } = await run(process.env.FFPROBE_PATH ?? "ffprobe",
    ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", file]);
  const info = JSON.parse(stdout) as { streams: Array<{ codec_type: string; width?: number; height?: number }>; format: { duration: string } };
  const video = info.streams.find((s) => s.codec_type === "video");
  return {
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    seconds: Number(info.format.duration),
    hasAudio: info.streams.some((s) => s.codec_type === "audio"),
  };
}

/** What is wrong with a finished file, in order: its size, its length against the length it should have (the
 *  clip's own, and longer with an end card after it), its sound. None when it is right. */
export function fileFaults(made: Measured, seconds: number): string[] {
  const faults: string[] = [];
  if (made.width !== FRAME.width || made.height !== FRAME.height) faults.push(`size ${made.width}x${made.height}, wanted ${FRAME.width}x${FRAME.height}`);
  // A hundredth of slack: 20.15 against 20 is inside the limit, whatever the floats say.
  if (Math.abs(made.seconds - seconds) > LENGTH_LIMIT + 1e-9) faults.push(`${made.seconds.toFixed(2)} s long, wanted ${seconds.toFixed(2)} s`);
  if (!made.hasAudio) faults.push("no sound");
  return faults;
}
