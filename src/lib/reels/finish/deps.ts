import "server-only";
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { completeFinish, getClipShots, getFinishForRun, saveFinishLook, saveFinishStressed, saveFinishTransitions, saveFinishWords, setFinishSteps } from "@/lib/db/reel-finishes";
import { getReelFinishInfo } from "@/lib/db/reels";
import { measureVideoFile } from "@/lib/media/ffmpeg";
import { uploadReelFinish } from "@/lib/storage";
import { transcribeUrl } from "@/lib/transcribe/elevenlabs";
import { FinalFinishFailure } from "./errors";
import { listenToClip } from "./listen";
import { findLook } from "./look";
import { pageHtml, renderVars } from "./page";
import { measure, renderPage } from "./render";
import type { FinishDeps, FinishPayload } from "./run";
import { rankStressed } from "./stress";
import { rankTransitions } from "./transitions";

// The real things a finish touches (D730): the database, the speech service, the worker's disk,
// its browser and storage. Built once per run by the finish task.

/** Where trigger.config.ts copies the page and its font in the worker's image. */
const PAGE_DIR = path.join("public", "reel-finish");
/** Finding a clip's cuts that takes longer than this has failed; every cut is then plain. */
const CUTS_TIMEOUT_MS = 60_000;
/** A transition is timed on its cut: the cuts are kept to three decimals (the look keeps one). */
const CUT_DECIMALS = 3;
/** The page's two faces: Gilroy for every style, Clash Display for Slam and Editorial's stressed word. */
const FONT_FILES = [path.join("src", "fonts", "gilroy", "Gilroy-SemiBold.ttf"), path.join("src", "fonts", "clash-display", "ClashDisplaySemibold.woff2")];

export function finishDeps(payload: FinishPayload, log: FinishDeps["log"]): FinishDeps {
  // The reel's style and its product's name are one row: read once, whichever is asked for first.
  let info: ReturnType<typeof getReelFinishInfo> | null = null;
  const reelInfo = (reelId: string) => (info ??= getReelFinishInfo(reelId));
  return {
    getSettings: async (reelId) => (await reelInfo(reelId)).settings,
    getProductName: async (reelId) => (await reelInfo(reelId)).productName,
    rank: rankStressed,
    saveStressed: saveFinishStressed,
    look: findLook,
    saveLook: saveFinishLook,
    cuts: async (file) => (await measureVideoFile(file, CUTS_TIMEOUT_MS, CUT_DECIMALS)).cuts,
    rankTransitions: (args) => rankTransitions(args),
    saveTransitions: saveFinishTransitions,
    getFinish: getFinishForRun,
    saveWords: saveFinishWords,
    setSteps: setFinishSteps,
    complete: completeFinish,
    getShots: getClipShots,
    listen: (url) => {
      const apiKey = process.env.ELEVEN_LABS_API_KEY;
      // No key is a setting to fix, not something a second attempt cures.
      if (!apiKey) throw new FinalFinishFailure("ELEVEN_LABS_API_KEY is not set");
      return listenToClip(url, { transcribe: (u) => transcribeUrl(u, { fetch, apiKey }), log });
    },
    tmpDir: () => mkdtemp(path.join(tmpdir(), "reel-finish-")),
    download: async (url, toFile) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`could not download the clip: ${res.status}`);
      await writeFile(toFile, Buffer.from(await res.arrayBuffer()));
    },
    measure,
    buildPage: async (dir, { clipFile, seconds, words, style, stressed, look, transitions }) => {
      await cp(path.join(process.cwd(), PAGE_DIR), dir, { recursive: true });
      await mkdir(path.join(dir, "assets", "fonts"), { recursive: true });
      await Promise.all(FONT_FILES.map((file) => cp(path.join(process.cwd(), file), path.join(dir, "assets", "fonts", path.basename(file)))));
      await rename(clipFile, path.join(dir, "assets", "reel.mp4"));
      await writeFile(path.join(dir, "index.html"), pageHtml(await readFile(path.join(dir, "index.template.html"), "utf8"), seconds));
      await writeFile(path.join(dir, "vars.json"), JSON.stringify(renderVars(words, style, stressed, look, transitions)));
    },
    render: renderPage,
    upload: async (file) =>
      (await uploadReelFinish({ clientId: payload.clientId, reelId: payload.reelId, versionId: payload.versionId, token: payload.token, body: await readFile(file) })).url,
    cleanUp: (dir) => rm(dir, { recursive: true, force: true }),
    log,
  };
}
