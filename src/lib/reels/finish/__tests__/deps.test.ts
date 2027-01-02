import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: vi.fn() }));

import { finishDeps } from "../deps";

// The logo's download, with a fake network: what it refuses, and where it puts the file (D740).
describe("fetching the brand's logo", () => {
  let dir: string;
  const fetchLogo = (url: string) => finishDeps({ reelId: "r1", clientId: "c1", versionId: "v1", clipUrl: "", token: "t1" }, () => {}).fetchLogo(url, dir);
  const answers = (body: BodyInit | null, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), "reel-logo-")); });
  afterEach(() => { vi.unstubAllGlobals(); rmSync(dir, { recursive: true, force: true }); });

  /** A PNG's first bytes: enough to be told as a picture. */
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

  it("puts it in the page's assets, named by the address's own type", async () => {
    answers(PNG);
    expect(await fetchLogo("https://files/brand/mark.PNG?v=2")).toBe("logo.png");
    expect([...readFileSync(path.join(dir, "assets", "logo.png"))]).toEqual([...PNG]);
  });
  it("refuses an address that answers 404", async () => {
    answers("gone", 404);
    await expect(fetchLogo("https://files/mark.svg")).rejects.toThrow(/404/);
  });
  it("refuses a file the page could not draw, and writes nothing", async () => {
    answers("<!doctype html><p>Sign in</p>");
    await expect(fetchLogo("https://files/mark.png")).rejects.toThrow(/picture/);
    answers('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    await expect(fetchLogo("https://files/mark.svg")).rejects.toThrow(/picture/);
    expect(existsSync(path.join(dir, "assets"))).toBe(false);
  });
  it("refuses a file over 5 MB", async () => {
    answers(new Uint8Array(5 * 1024 * 1024 + 1));
    await expect(fetchLogo("https://files/mark.png")).rejects.toThrow(/too big/);
  });
  it("refuses an address that names no logo type, without downloading it", async () => {
    answers("x");
    await expect(fetchLogo("https://files/mark.gif")).rejects.toThrow(/gif/);
    await expect(fetchLogo("https://files/mark")).rejects.toThrow(/none/);
    expect(fetch).not.toHaveBeenCalled();
  });
});

// The page built twice in one folder: a finish whose end card cannot be rendered is rendered again without it.
describe("building the finish page", () => {
  it("can be done again in the same folder, after the clip's file has been moved", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "reel-page-"));
    try {
      const clipFile = path.join(dir, "clip.mp4");
      writeFileSync(clipFile, "clip");
      const { buildPage } = finishDeps({ reelId: "r1", clientId: "c1", versionId: "v1", clipUrl: "", token: "t1" }, () => {});
      const end = { kind: "card" as const, words: { line: "Glow", button: "Shop now", where: "" }, mark: "name" as const, brandName: "DermDoc", logo: null, last: null };
      const args = { clipFile, seconds: 20, words: [], style: "none" as const, stressed: [], look: null, transitions: null };
      await buildPage(dir, { ...args, end });
      const first = readFileSync(path.join(dir, "index.html"), "utf8");
      await buildPage(dir, { ...args, end: null });
      expect(readFileSync(path.join(dir, "assets", "reel.mp4"), "utf8")).toBe("clip");
      expect(readFileSync(path.join(dir, "index.html"), "utf8")).not.toBe(first);
      expect(readFileSync(path.join(dir, "vars.json"), "utf8")).not.toContain("DermDoc");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
