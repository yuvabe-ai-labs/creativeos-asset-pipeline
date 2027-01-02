import "server-only";
import { uploadReelSheet } from "@/lib/storage";
import { SHEET_TIMEOUT_MS } from "../constants";
import { logClip } from "./log";
import type { SheetGrid } from "./sheet-plan";

// D745 — a reel's sketches stitched into the one storyboard sheet the video model is sent. The sheet
// is an extra: when it can't be made in time the clip goes without it, so nothing here throws.

/** Mean chroma above this is a colour sketch. Measured on the lotion reel's 18 sketches (2027-01-02):
 *  line sketches, whose paper is a warm off-white, 9.6 to 13.1; colour sketches 21.7 to 54.3. */
const COLOUR_CHROMA = 17;
const SAMPLE_WIDTH = 64;
/** Where the pen lines of a colour sketch part from its washes. */
const PEN_THRESHOLD = 95;

async function loadSharp() {
  return (await import("sharp")).default;
}

/** True when a sketch is a colour one (drawn before D745). */
export async function isColourSketch(bytes: Buffer): Promise<boolean> {
  const sharp = await loadSharp();
  const data = await sharp(bytes).resize({ width: SAMPLE_WIDTH }).flatten({ background: "#ffffff" })
    .toColourspace("srgb").raw().toBuffer();
  let chroma = 0;
  for (let i = 0; i < data.length; i += 3) {
    chroma += Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
  }
  return chroma / (data.length / 3) > COLOUR_CHROMA;
}

/** A colour sketch's lines on white. Taken at the sketch's own size, before it is made a panel:
 *  sharp resizes ahead of a threshold in one pipeline, which would thin the lines away. */
async function penLines(bytes: Buffer): Promise<Buffer> {
  const sharp = await loadSharp();
  return sharp(bytes).flatten({ background: "#ffffff" }).greyscale().normalise()
    .threshold(PEN_THRESHOLD).png().toBuffer();
}

/** The largest 9:16 panel that lets the whole grid fit inside `size`. */
function layout(grid: SheetGrid, size: { width: number; height: number }) {
  const { across, down } = grid;
  const line = Math.max(2, Math.round(size.width / 240));
  let width = Math.floor((size.width - line * (across - 1)) / across);
  let height = Math.round(width * 16 / 9);
  if (height * down + line * (down - 1) > size.height) {
    height = Math.floor((size.height - line * (down - 1)) / down);
    width = Math.round(height * 9 / 16);
  }
  return { line, width, height };
}

/** One JPEG, no larger than `size`: panels touching, one black line between them, empty cells white. */
export async function stitchSheet(
  panels: readonly Buffer[], grid: SheetGrid, size: { width: number; height: number },
): Promise<Buffer> {
  const sharp = await loadSharp();
  const { line, width, height } = layout(grid, size);
  const blank = await sharp({ create: { width, height, channels: 3, background: "#ffffff" } }).png().toBuffer();
  const cells = await Promise.all(Array.from({ length: grid.across * grid.down }, async (_, i) => {
    const bytes = panels[i];
    const input = bytes
      ? await sharp(await isColourSketch(bytes) ? await penLines(bytes) : bytes)
        .resize(width, height, { fit: "cover" }).flatten({ background: "#ffffff" }).png().toBuffer()
      : blank;
    return { input, left: (i % grid.across) * (width + line), top: Math.floor(i / grid.across) * (height + line) };
  }));
  return sharp({
    create: {
      width: grid.across * width + line * (grid.across - 1),
      height: grid.down * height + line * (grid.down - 1),
      channels: 3,
      background: "#000000",
    },
  }).composite(cells).jpeg({ quality: 90 }).toBuffer();
}

type Deps = { fetchImpl?: typeof fetch; upload?: typeof uploadReelSheet };

/** The stored sheet's address, or null when it could not be made in time. Never throws. */
export async function makeSheet(
  args: { urls: readonly string[]; grid: SheetGrid; size: { width: number; height: number }; clientId: string; reelId: string },
  deps: Deps = {},
): Promise<string | null> {
  const { urls, grid, size, clientId, reelId } = args;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const upload = deps.upload ?? uploadReelSheet;
  let late = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      late = true;
      reject(new Error("The sheet was not made in time."));
    }, SHEET_TIMEOUT_MS);
  });
  const make = async () => {
    const panels = await Promise.all(urls.map(async (url) => {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(SHEET_TIMEOUT_MS) });
      if (!res.ok) throw new Error(`A sketch answered ${res.status}.`);
      return Buffer.from(await res.arrayBuffer());
    }));
    const body = await stitchSheet(panels, grid, size);
    // The press has gone on without the sheet by now: don't store one nothing points at.
    if (late) return null;
    const stored = await upload({ clientId, reelId, body });
    logClip("a storyboard sheet was stored", { reelId, panels: urls.length, bytes: body.length });
    return stored.url;
  };
  try {
    return await Promise.race([make(), deadline]);
  } catch (e) {
    logClip("the storyboard sheet could not be made", { reelId, panels: urls.length, error: e instanceof Error ? e.message : e });
    return null;
  } finally {
    clearTimeout(timer);
  }
}
