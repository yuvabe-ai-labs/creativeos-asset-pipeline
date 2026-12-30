import "server-only";
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { completeFinish, getClipScript, getFinishForRun, getReelFinishSettings, saveFinishWords, setFinishSteps, stopFinish } from "@/lib/db/reel-finishes";
import { uploadReelFinish } from "@/lib/storage";
import { transcribeUrl } from "@/lib/transcribe/elevenlabs";
import { FinalFinishFailure } from "./errors";
import { listenToClip } from "./listen";
import { pageHtml, renderVars } from "./page";
import { measure, renderPage } from "./render";
import type { FinishDeps, FinishPayload } from "./run";

// The real things a finish touches (D730): the database, the speech service, the worker's disk,
// its browser and storage. Built once per run by the finish task.

/** Where trigger.config.ts copies the page and its font in the worker's image. */
const PAGE_DIR = path.join("public", "reel-finish");
const FONT_FILE = path.join("src", "fonts", "gilroy", "Gilroy-SemiBold.ttf");

export function finishDeps(payload: FinishPayload, log: FinishDeps["log"]): FinishDeps {
  return {
    getFinish: getFinishForRun,
    saveWords: saveFinishWords,
    setSteps: setFinishSteps,
    complete: completeFinish,
    stop: stopFinish,
    getScript: getClipScript,
    getSettings: getReelFinishSettings,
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
    buildPage: async (dir, { clipFile, seconds, words }) => {
      await cp(path.join(process.cwd(), PAGE_DIR), dir, { recursive: true });
      await mkdir(path.join(dir, "assets", "fonts"), { recursive: true });
      await cp(path.join(process.cwd(), FONT_FILE), path.join(dir, "assets", "fonts", "Gilroy-SemiBold.ttf"));
      await rename(clipFile, path.join(dir, "assets", "reel.mp4"));
      await writeFile(path.join(dir, "index.html"), pageHtml(await readFile(path.join(dir, "index.template.html"), "utf8"), seconds));
      await writeFile(path.join(dir, "vars.json"), JSON.stringify(renderVars(words)));
    },
    render: renderPage,
    upload: async (file) =>
      (await uploadReelFinish({ clientId: payload.clientId, reelId: payload.reelId, versionId: payload.versionId, token: payload.token, body: await readFile(file) })).url,
    cleanUp: (dir) => rm(dir, { recursive: true, force: true }),
    log,
  };
}
