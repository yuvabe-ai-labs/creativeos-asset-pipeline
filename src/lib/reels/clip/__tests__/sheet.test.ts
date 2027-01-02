import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/storage", () => ({ uploadReelSheet: vi.fn() }));

import { SHEET_TIMEOUT_MS } from "../../constants";
import { isColourSketch, makeSheet, stitchSheet } from "../sheet";

type Rgb = { r: number; g: number; b: number };

const SIZE = { width: 720, height: 1280 };
const WHITE: Rgb = { r: 255, g: 255, b: 255 };
const GREY: Rgb = { r: 128, g: 128, b: 128 };
/** The paper of the real line sketches: warm, so close under the colour threshold. */
const OFF_WHITE: Rgb = { r: 237, g: 233, b: 224 };
const SKIN: Rgb = { r: 224, g: 172, b: 140 };

const solid = (background: Rgb, width = 90, height = 160) =>
  sharp({ create: { width, height, channels: 3, background } });

const png = (background: Rgb) => solid(background).png().toBuffer();

/** A sketch-shaped picture: one colour, with black lines drawn across it. */
async function withLines(background: Rgb): Promise<Buffer> {
  const line = await solid({ r: 0, g: 0, b: 0 }, 70, 4).png().toBuffer();
  return solid(background)
    .composite([40, 80, 120].map((top) => ({ input: line, left: 10, top })))
    .png().toBuffer();
}

const blackLinesOnOffWhite = () => withLines(OFF_WHITE);
const skinToneWash = () => withLines(SKIN);

async function read(jpeg: Buffer) {
  const { data, info } = await sharp(jpeg).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const pixel = (x: number, y: number) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
  let chroma = 0;
  for (let i = 0; i < data.length; i += 3) {
    chroma += Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
  }
  return { width: info.width, height: info.height, pixel, chroma: chroma / (data.length / 3) };
}

const isBlack = (p: number[]) => p.every((v) => v < 40);
const isWhite = (p: number[]) => p.every((v) => v > 215);

describe("isColourSketch", () => {
  it("a line drawing is not a colour sketch; a colour wash is", async () => {
    expect(await isColourSketch(await blackLinesOnOffWhite())).toBe(false);
    expect(await isColourSketch(await skinToneWash())).toBe(true);
  });

  it("reads a one-channel grey picture as not colour", async () => {
    const grey = await solid(GREY).greyscale().png().toBuffer();
    expect(await isColourSketch(grey)).toBe(false);
  });
});

describe("stitchSheet", () => {
  it("nine panels: the clip's width, never taller than the clip, a black line between panels", async () => {
    const nine = Array.from({ length: 9 }, () => null);
    const panels = await Promise.all(nine.map(() => png(WHITE)));
    const out = await read(await stitchSheet(panels, { panels: 9, across: 3, down: 3 }, SIZE));
    // 3 px lines, 238 by 423 panels.
    expect([out.width, out.height]).toEqual([720, 1275]);
    expect(isWhite(out.pixel(119, 211))).toBe(true);
    expect(isBlack(out.pixel(239, 211))).toBe(true);
    expect(isBlack(out.pixel(119, 424))).toBe(true);
  });

  it("five panels in a 3 by 2 grid: the sixth cell is white, not black", async () => {
    const panels = await Promise.all([WHITE, WHITE, WHITE, GREY, WHITE].map(png));
    const out = await read(await stitchSheet(panels, { panels: 5, across: 3, down: 2 }, SIZE));
    expect([out.width, out.height]).toEqual([720, 849]);
    expect(isWhite(out.pixel(601, 637))).toBe(true);
    // Panels fill the rows left to right: the fourth starts the second row.
    for (const v of out.pixel(119, 637)) expect(Math.abs(v - 128)).toBeLessThan(10);
  });

  it("twelve panels (4 by 3) still fit inside 720 by 1280", async () => {
    const panels = await Promise.all(Array.from({ length: 12 }, () => png(WHITE)));
    const out = await read(await stitchSheet(panels, { panels: 12, across: 4, down: 3 }, SIZE));
    expect(out.width).toBeLessThanOrEqual(720);
    expect(out.height).toBeLessThanOrEqual(1280);
  });

  it("shrinks the panels by height when the rows would stand taller than the clip", async () => {
    const panels = await Promise.all(Array.from({ length: 6 }, () => png(WHITE)));
    const out = await read(await stitchSheet(panels, { panels: 6, across: 2, down: 3 }, SIZE));
    expect(out.width).toBeLessThanOrEqual(720);
    expect(out.height).toBeLessThanOrEqual(1280);
    expect(out.height).toBeGreaterThan(1270);
  });

  it("a colour sketch goes in as pen lines only: its panel has no colour left", async () => {
    const wash = await skinToneWash();
    const out = await read(await stitchSheet([wash], { panels: 1, across: 1, down: 1 }, SIZE));
    expect(out.chroma).toBeLessThan(2);
    // The wash is gone to paper and the line is still there (the second line sits at 80-84 of 160).
    expect(isWhite(out.pixel(360, 160))).toBe(true);
    expect(isBlack(out.pixel(360, 656))).toBe(true);
  });
});

describe("makeSheet", () => {
  const URLS = ["https://x/1.png", "https://x/2.png"];
  const ARGS = { urls: URLS, grid: { panels: 2, across: 2, down: 1 }, size: SIZE, clientId: "c1", reelId: "r1" };
  const STORED = "https://storage.googleapis.com/b/clients/c1/reels/r1/sheets/s.jpg";

  const storing = () => vi.fn(async (a: { clientId: string; reelId: string; body: Buffer }) => ({ url: STORED, path: `${a.reelId}/s.jpg` }));
  const answering = async () => {
    const bytes = await blackLinesOnOffWhite();
    return vi.fn(async () => new Response(new Uint8Array(bytes))) as unknown as typeof fetch;
  };

  afterEach(() => { vi.useRealTimers(); });

  it("stores one jpg and returns its address", async () => {
    const upload = storing();
    expect(await makeSheet(ARGS, { fetchImpl: await answering(), upload })).toBe(STORED);
    expect(upload).toHaveBeenCalledTimes(1);
    const [{ clientId, reelId, body }] = upload.mock.calls[0];
    expect([clientId, reelId]).toEqual(["c1", "r1"]);
    expect((await sharp(body).metadata()).format).toBe("jpeg");
  });

  it("returns null when a sketch answers 404", async () => {
    const upload = storing();
    const fetchImpl = vi.fn(async () => new Response(null, { status: 404 })) as unknown as typeof fetch;
    expect(await makeSheet(ARGS, { fetchImpl, upload })).toBeNull();
    expect(upload).not.toHaveBeenCalled();
  });

  it("returns null when a sketch never answers, inside the time limit", async () => {
    vi.useFakeTimers();
    const upload = storing();
    const fetchImpl = vi.fn(() => new Promise<Response>(() => {})) as unknown as typeof fetch;
    let result: string | null | undefined;
    void makeSheet(ARGS, { fetchImpl, upload }).then((r) => { result = r; });
    await vi.advanceTimersByTimeAsync(SHEET_TIMEOUT_MS - 1);
    expect(result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toBeNull();
    expect(upload).not.toHaveBeenCalled();
  });

  it("stores nothing when the sketches answer only after the time limit", async () => {
    vi.useFakeTimers();
    const upload = storing();
    const bytes = await blackLinesOnOffWhite();
    const answers: ((r: Response) => void)[] = [];
    const fetchImpl = vi.fn(() => new Promise<Response>((resolve) => { answers.push(resolve); })) as unknown as typeof fetch;
    const out = makeSheet(ARGS, { fetchImpl, upload });
    await vi.advanceTimersByTimeAsync(SHEET_TIMEOUT_MS);
    expect(await out).toBeNull();
    vi.useRealTimers();
    for (const answer of answers) answer(new Response(new Uint8Array(bytes)));
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(upload).not.toHaveBeenCalled();
  });

  it("returns null when the upload throws", async () => {
    const upload = vi.fn(async () => { throw new Error("no bucket"); });
    expect(await makeSheet(ARGS, { fetchImpl: await answering(), upload })).toBeNull();
    expect(upload).toHaveBeenCalledTimes(1);
  });
});
