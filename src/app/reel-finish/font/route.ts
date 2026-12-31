import { readFile } from "node:fs/promises";
import path from "node:path";
import { apiError } from "@/lib/api/route-helpers";

// GET /reel-finish/font[?family=clash] → the font file
// The two faces the reel finish page draws captions in (D734), for the board's preview: there the
// page is served by the app, without the font files the worker puts beside it. Only these two files
// are ever served; the query picks between them and names no path. Signed-in people only (the proxy).

const FONTS = {
  gilroy: { file: path.join("src", "fonts", "gilroy", "Gilroy-SemiBold.ttf"), type: "font/ttf" },
  clash: { file: path.join("src", "fonts", "clash-display", "ClashDisplaySemibold.woff2"), type: "font/woff2" },
} as const;

export async function GET(req: Request) {
  const font = new URL(req.url).searchParams.get("family") === "clash" ? FONTS.clash : FONTS.gilroy;
  try {
    const bytes = await readFile(path.join(process.cwd(), font.file));
    return new Response(new Uint8Array(bytes), { headers: { "Content-Type": font.type, "Cache-Control": "private, max-age=31536000, immutable" } });
  } catch (e) {
    console.error("[reel-finish] could not read a font", { file: font.file, error: e instanceof Error ? e.message : e });
    return apiError("Not found", 404);
  }
}
