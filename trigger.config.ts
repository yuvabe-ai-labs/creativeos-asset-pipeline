import { defineConfig } from "@trigger.dev/sdk/v3";
import { additionalFiles, additionalPackages, ffmpeg } from "@trigger.dev/build/extensions/core";
import { puppeteer } from "@trigger.dev/build/extensions/puppeteer";

// The Trigger.dev CLI's own config loader doesn't read .env before evaluating this
// file, so load it ourselves (Node 20.6+ built-in — no dependency needed) rather than
// requiring a manual shell export every time. Each load is wrapped in try/catch:
// harmless if the file doesn't exist in whatever context this file gets evaluated in
// (e.g. already-loaded env in a deploy pipeline).
//
// Order matters: process.loadEnvFile() never overwrites a var that is already set, so
// the FIRST file to define a key wins. .env goes first because it's the deliberate
// staging/production switch written by `npm run env:staging` / `env:prod`; .env.local
// (the everyday local file Next.js reads) only fills in what's still missing.
for (const envFile of [".env", ".env.local"]) {
  try {
    process.loadEnvFile(envFile);
  } catch {
    // file not present — fall through to the next one / already-set env vars
  }
}

// Staging and production are separate Trigger.dev projects (free-tier accounts don't
// support multiple environments within one project) — read the ref from whichever
// .env is currently active (npm run env:staging / env:prod), not hardcoded.
// TRIGGER_LOCAL_PROJECT_REF: set it only in your own local .env to run `trigger dev` on your own
// Trigger.dev account, so another person's dev worker on the shared account cannot take your runs.
// Pair it with that project's dev key in TRIGGER_SECRET_KEY. Deploys never set it.
const projectId = process.env.TRIGGER_LOCAL_PROJECT_REF || "proj_oowdgamapcwpnltwkxde"
if (!projectId) {
  throw new Error(
    "Missing TRIGGER_PROJECT_ID — run npm run env:staging or npm run env:prod first.",
  );
}

export default defineConfig({
  project: projectId,
  dirs: ["./trigger"],
  build: {
    // sharp is a native module (a platform-specific .node binary), which esbuild cannot bundle.
    // Marked external, Trigger installs it into the deploy image instead — at the version found in
    // node_modules — so the Linux build gets the Linux binary rather than this machine's. Needed
    // since the Seedance provider re-encodes out-of-range images before sending them
    // (src/lib/video-gen/providers/seedance-images.ts).
    external: ["sharp"],
    // D282 — the video-voice-change task extracts and replaces audio with ffmpeg. The extension
    // installs the binary into the deploy image and sets FFMPEG_PATH.
    // D393 — the editor-export task ships the caption fonts in each Premiere package; it reads
    // them from src/fonts/captions at runtime, so they are copied into the deploy image.
    // D723 — a reel is finished by recording a web page with Chrome (HyperFrames). puppeteer() installs
    // Chrome and sets PUPPETEER_EXECUTABLE_PATH. HyperFrames goes into the image only, never into the
    // app's package.json: installing it there bumps three of the app's own packages. The page and the
    // font it draws captions in are copied in beside the code. No `runtime` is set: the default build
    // is node-24, which HyperFrames 0.9.65 runs on.
    extensions: [
      ffmpeg(),
      puppeteer(),
      additionalPackages({ packages: ["hyperframes@0.9.65"] }),
      additionalFiles({ files: ["./src/fonts/captions/**", "./src/fonts/gilroy/**", "./src/fonts/clash-display/**", "./public/reel-finish/**"] }),
    ],
  },
  maxDuration: 1200,
  retries: {
    enabledInDev: false,
    default: {
      maxAttempts: 2,
      minTimeoutInMs: 5000,
      maxTimeoutInMs: 30000,
      factor: 2,
    },
  },
});
