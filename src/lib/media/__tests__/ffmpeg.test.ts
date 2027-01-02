import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { extractAudio, replaceAudio, probeDurationSeconds, parseVideoMeasure, measureVideo, measureVideoFile, framesEvery, lastFrameArgs, lastFrameOf, readFileWithin, saveStreamArgs, StreamTooBigError } from "../ffmpeg";

const bin = process.env.FFMPEG_PATH ?? "ffmpeg";
const hasFfmpeg = spawnSync(bin, ["-version"]).status === 0;

// D282 review fix — ffprobe ships next to ffmpeg in every distribution used here (including the
// WinGet Gyan build named in the task's verification command), so it's derived from FFMPEG_PATH
// the same way trigger.config.ts's ffmpeg build extension expects, rather than adding a second
// env var.
const ffprobeBin = bin.replace(/ffmpeg(\.exe)?$/i, (m) => (m.toLowerCase() === "ffmpeg.exe" ? "ffprobe.exe" : "ffprobe"));
const hasFfprobe = hasFfmpeg && spawnSync(ffprobeBin, ["-version"]).status === 0;

// Build a 2-second clip with a test pattern and a tone, using ffmpeg itself — no binary fixture
// in the repo.
function makeClip(withAudio: boolean): Buffer {
  const dir = mkdtempSync(path.join(tmpdir(), "ffmpeg-fixture-"));
  const out = path.join(dir, "clip.mp4");
  const args = ["-y", "-f", "lavfi", "-i", "testsrc=size=160x120:rate=10:duration=2"];
  if (withAudio) args.push("-f", "lavfi", "-i", "sine=frequency=440:duration=2");
  args.push("-pix_fmt", "yuv420p", "-shortest", out);
  spawnSync(bin, args);
  const bytes = readFileSync(out);
  rmSync(dir, { recursive: true, force: true });
  return bytes;
}

/** A video-only clip (no audio track) of the given duration — the "source video" side of the
 * padding test, so its length is unambiguously what `-shortest` should preserve. */
function makeVideoOnly(durationSeconds: number): Buffer {
  const dir = mkdtempSync(path.join(tmpdir(), "ffmpeg-fixture-"));
  const out = path.join(dir, "clip.mp4");
  spawnSync(bin, [
    "-y", "-f", "lavfi", "-i", `testsrc=size=160x120:rate=10:duration=${durationSeconds}`,
    "-pix_fmt", "yuv420p", out,
  ]);
  const bytes = readFileSync(out);
  rmSync(dir, { recursive: true, force: true });
  return bytes;
}

/** A standalone tone, shorter than the video above — stands in for ElevenLabs' voiced audio
 * coming back shorter than the source. */
function makeTone(durationSeconds: number): Buffer {
  const dir = mkdtempSync(path.join(tmpdir(), "ffmpeg-fixture-"));
  const out = path.join(dir, "tone.mp3");
  spawnSync(bin, ["-y", "-f", "lavfi", "-i", `sine=frequency=440:duration=${durationSeconds}`, out]);
  const bytes = readFileSync(out);
  rmSync(dir, { recursive: true, force: true });
  return bytes;
}

/** ffprobe's own read of a buffer's container duration, in seconds — a second, independent
 * measurement to check `probeDurationSeconds` (the ffmpeg-stderr-based one under test) against. */
function ffprobeDurationSeconds(buf: Buffer): number {
  const dir = mkdtempSync(path.join(tmpdir(), "ffprobe-fixture-"));
  const file = path.join(dir, "probe.mp4");
  writeFileSync(file, buf);
  const res = spawnSync(ffprobeBin, [
    "-v", "error",
    "-show_entries", "format=duration",
    "-of", "csv=p=0",
    file,
  ]);
  rmSync(dir, { recursive: true, force: true });
  return parseFloat(res.stdout.toString().trim());
}

describe.skipIf(!hasFfmpeg)("ffmpeg helpers (needs ffmpeg on PATH)", () => {
  it("extracts an MP3 from a clip with sound", async () => {
    const audio = await extractAudio(makeClip(true));
    expect(audio.length).toBeGreaterThan(1000);
  });

  it("rejects a silent clip", async () => {
    await expect(extractAudio(makeClip(false))).rejects.toThrow(/ffmpeg/);
  });

  it("replaces the audio and keeps a playable MP4 with sound", async () => {
    const clip = makeClip(true);
    const audio = await extractAudio(clip);
    const out = await replaceAudio(clip, audio);
    expect(out.subarray(4, 8).toString("ascii")).toBe("ftyp");
    expect((await extractAudio(out)).length).toBeGreaterThan(1000);
  });

  it.skipIf(!hasFfprobe)(
    "pads shorter voiced audio with silence so the video's own length wins, not -shortest's",
    async () => {
      const video = makeVideoOnly(2);
      const shortTone = makeTone(1);
      const out = await replaceAudio(video, shortTone);
      const duration = ffprobeDurationSeconds(out);
      // Without `-af apad`, `-shortest` would cut this to ~1s (the tone's length). The video
      // stream is stream-copied and untouched, so the output should still read as ~2s.
      expect(duration).toBeGreaterThan(1.8);
      expect(duration).toBeLessThan(2.3);
    },
  );

  it("measures media duration", async () => {
    const audio = await extractAudio(makeClip(true));
    expect(await probeDurationSeconds(audio, "mp3")).toBeGreaterThan(1.8);
    expect(await probeDurationSeconds(audio, "mp3")).toBeLessThan(2.3);
  });
});

describe("measuring a video's length and cuts (D661)", () => {
  it("reads the length and the cuts from ffmpeg's output", () => {
    const out = "  Duration: 00:00:15.02, start: 0.000000\n[Parsed_showinfo_1 @ 0x1] n:0 pts:1 pts_time:0.2 \n[Parsed_showinfo_1 @ 0x1] n:1 pts:2 pts_time:3.1333 \n[Parsed_showinfo_1 @ 0x1] n:2 pts:3 pts_time:6.6 \n[Parsed_showinfo_1 @ 0x1] n:3 pts:4 pts_time:11.0667 ";
    expect(parseVideoMeasure(out)).toEqual({ lengthSeconds: 15, cuts: [3.1, 6.6, 11.1] });
    expect(parseVideoMeasure("  Duration: 00:00:08.00, start: 0")).toEqual({ lengthSeconds: 8, cuts: [] });
    expect(parseVideoMeasure("Invalid data found when processing input")).toBeNull();
  });
  it("sorts the cuts and keeps each once", () => {
    expect(parseVideoMeasure("Duration: 00:00:10.00\n pts_time:6.62 \n pts_time:3.1 \n pts_time:6.58 ")).toEqual({ lengthSeconds: 10, cuts: [3.1, 6.6] });
  });
  it("keeps cuts to three decimals when asked (transitions, D739), and to one otherwise", () => {
    const out = "Duration: 00:00:15.02\n pts_time:12.752 \n pts_time:3.13333 ";
    expect(parseVideoMeasure(out, 3)).toEqual({ lengthSeconds: 15, cuts: [3.133, 12.752] });
    expect(parseVideoMeasure(out)).toEqual({ lengthSeconds: 15, cuts: [3.1, 12.8] });
  });
  it("counts one cut seen on two frames running as one cut, also at three decimals", () => {
    const out = "Duration: 00:00:10.00\n pts_time:6.625 \n pts_time:3.1 \n pts_time:6.583 \n pts_time:6.9 ";
    expect(parseVideoMeasure(out, 3)).toEqual({ lengthSeconds: 10, cuts: [3.1, 6.583, 6.9] });
  });
  it.skipIf(!hasFfmpeg)("finds the one cut in a clip made of two different pictures", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ffmpeg-fixture-"));
    const out = path.join(dir, "two.mp4");
    spawnSync(bin, ["-y", "-f", "lavfi", "-i", "color=c=red:size=160x120:rate=10:duration=2", "-f", "lavfi", "-i", "testsrc=size=160x120:rate=10:duration=2",
      "-filter_complex", "[0:v][1:v]concat=n=2:v=1[v]", "-map", "[v]", "-pix_fmt", "yuv420p", out]);
    const clip = readFileSync(out);
    rmSync(dir, { recursive: true, force: true });
    const m = await measureVideo(clip, "mp4");
    expect(m.lengthSeconds).toBe(4);
    expect(m.cuts).toEqual([2]);
  }, 30_000);
  it.skipIf(!hasFfmpeg)("measures a file where it lies, and takes a frame from it every half second (D738)", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ffmpeg-fixture-"));
    try {
      const clip = path.join(dir, "two.mp4");
      spawnSync(bin, ["-y", "-f", "lavfi", "-i", "color=c=red:size=160x120:rate=10:duration=2", "-f", "lavfi", "-i", "testsrc=size=160x120:rate=10:duration=2",
        "-filter_complex", "[0:v][1:v]concat=n=2:v=1[v]", "-map", "[v]", "-pix_fmt", "yuv420p", clip]);
      expect(await measureVideoFile(clip)).toEqual({ lengthSeconds: 4, cuts: [2] });
      const frames = await framesEvery(clip, path.join(dir, "look"), 0.5);
      // A 4 s clip: a frame at 0, 0.5 … 3.5, give or take the one at the very end.
      expect(frames.length).toBeGreaterThanOrEqual(8);
      expect(frames.length).toBeLessThanOrEqual(9);
      expect(frames.slice(0, 3).map((f) => f.t)).toEqual([0, 0.5, 1]);
      // Each is a JPEG, in time order.
      for (const f of frames) expect(readFileSync(f.file).subarray(0, 2).toString("hex")).toBe("ffd8");
      expect(frames.map((f) => f.t)).toEqual([...frames.map((f) => f.t)].sort((a, b) => a - b));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
  it.skipIf(!hasFfmpeg)("a frame shows the clip at its own time, never a later moment: one taken just before a cut is the shot before it", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ffmpeg-fixture-"));
    try {
      // Red for 1.2 s, then blue: the frame for 1.0 s must still be red, and the one for 1.5 s blue.
      const clip = path.join(dir, "cut.mp4");
      spawnSync(bin, ["-y", "-f", "lavfi", "-i", "color=c=red:size=160x120:rate=30:duration=1.2", "-f", "lavfi", "-i", "color=c=blue:size=160x120:rate=30:duration=1.8",
        "-filter_complex", "[0:v][1:v]concat=n=2:v=1[v]", "-map", "[v]", "-pix_fmt", "yuv420p", clip]);
      const frames = await framesEvery(clip, path.join(dir, "look"), 0.5);
      const colour = (file: string) => [...spawnSync(bin, ["-v", "error", "-i", file, "-vf", "scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).stdout.subarray(0, 3)];
      const at = (t: number) => colour(frames.find((f) => f.t === t)!.file);
      const isRed = ([r, , b]: number[]) => r > 150 && b < 100;
      const isBlue = ([r, , b]: number[]) => b > 150 && r < 100;
      expect(isRed(at(0))).toBe(true);
      expect(isRed(at(1))).toBe(true);
      expect(isBlue(at(1.5))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
  it("the last frame: reads the last second and keeps writing over one picture, so the final one stays", () => {
    expect(lastFrameArgs("clip.mp4", "last.jpg")).toEqual(["-sseof", "-1", "-i", "clip.mp4", "-update", "1", "-q:v", "3", "last.jpg"]);
  });
  it.skipIf(!hasFfmpeg)("the last frame is found when the sound outlasts the picture", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ffmpeg-fixture-"));
    try {
      const clip = path.join(dir, "long-sound.mp4"), out = path.join(dir, "last.jpg");
      spawnSync(bin, ["-y", "-f", "lavfi", "-i", "color=c=blue:size=160x120:rate=24:duration=2", "-f", "lavfi", "-i", "sine=frequency=440:duration=2.2", "-pix_fmt", "yuv420p", clip]);
      await lastFrameOf(clip, out, 20_000);
      expect(readFileSync(out).subarray(0, 2).toString("hex")).toBe("ffd8");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
  it.skipIf(!hasFfmpeg)("the last frame is the end of the clip, as a JPEG at the clip's own size", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ffmpeg-fixture-"));
    try {
      const clip = path.join(dir, "cut.mp4"), out = path.join(dir, "last.jpg");
      spawnSync(bin, ["-y", "-f", "lavfi", "-i", "color=c=red:size=160x120:rate=24:duration=1", "-f", "lavfi", "-i", "color=c=blue:size=160x120:rate=24:duration=1",
        "-filter_complex", "[0:v][1:v]concat=n=2:v=1[v]", "-map", "[v]", "-pix_fmt", "yuv420p", clip]);
      await lastFrameOf(clip, out, 20_000);
      const pixels = spawnSync(bin, ["-v", "error", "-i", out, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).stdout;
      expect(pixels.length).toBe(160 * 120 * 3);
      expect(pixels[2]).toBeGreaterThan(150);
      expect(pixels[0]).toBeLessThan(100);
      // Nothing to read: it throws, so the end card goes on without it.
      await expect(lastFrameOf(path.join(dir, "gone.mp4"), path.join(dir, "none.jpg"))).rejects.toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
  it.skipIf(!hasFfmpeg)("says so when the file is not a video", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ffmpeg-fixture-"));
    try {
      const file = path.join(dir, "no.mp4");
      writeFileSync(file, "not a video");
      await expect(measureVideoFile(file)).rejects.toThrow("ffmpeg could not measure the video");
      await expect(framesEvery(file, path.join(dir, "look"), 0.5)).rejects.toThrow(/ffmpeg exited/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
  it.skipIf(!hasFfmpeg)("says so when the bytes are not a video", async () => {
    await expect(measureVideo(Buffer.from("not a video"), "mp4")).rejects.toThrow("ffmpeg could not measure the video");
  }, 30_000);
});

// Spec §4 — a pin's stream. Never run against a real address: only what can be checked without one.
describe("saving a pin's stream", () => {
  it("lets ffmpeg use https only, copies as it is, and stops writing past the limit", () => {
    expect(saveStreamArgs("https://v1.pinimg.com/videos/a.m3u8", "/tmp/out.mp4", 100)).toEqual([
      "-protocol_whitelist", "https,tls,tcp,crypto", "-i", "https://v1.pinimg.com/videos/a.m3u8",
      "-c", "copy", "-fs", "101", "-movflags", "+faststart", "/tmp/out.mp4",
    ]);
  });
  it("reads the saved file only when it is within the limit", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "stream-size-"));
    try {
      const file = path.join(dir, "stream.mp4");
      writeFileSync(file, Buffer.alloc(100));
      expect((await readFileWithin(file, 100)).length).toBe(100);
      await expect(readFileWithin(file, 99)).rejects.toBeInstanceOf(StreamTooBigError);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
