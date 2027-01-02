// Renders the reel finish page on this laptop, to look at it before it goes to the worker (D730).
//   node --experimental-strip-types scripts/reel-finish-local.mjs <clip.mp4> <words.json> <out.mp4> [style] [stressed] [look.json] [transitions.json] [end.json]
// words.json is [{ text, start, end }]. style is highlight (the default), karaoke, slam, editorial or
// none; stressed is the stressed words' indexes as JSON, e.g. "[2,7]". look.json is what was found in
// the clip, { cuts, frames } (D738); without it, or given as "-", the captions are drawn at home.
// transitions.json is the clip's cuts and the transition on each, { cuts, perCut } (D739), e.g.
// { "cuts": [2.4, 5.1], "perCut": ["flash", null] }; without it, or given as "-", every cut is plain.
// end.json is the end card as the finish run hands it to the page, { kind, words: { line, button, where }, mark,
// brandName, logo, last } (D742); its logo and last are paths of pictures on this laptop (or null), copied
// beside the page. Without it there is no end card. No model is asked for anything. HyperFrames is fetched by npx into a temp folder: it is
// never installed in the app (it bumps the app's own packages). Needs ffprobe on the PATH.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { endSpan } from "../public/reel-finish/end.mjs";
import { pageHtml, renderVars } from "../src/lib/reels/finish/page.ts";

const [clip, wordsFile, out, style = "highlight", stressed = "[]", lookFile, transitionsFile, endFile] = process.argv.slice(2);
if (!clip || !wordsFile || !out) {
  console.error("Usage: node --experimental-strip-types scripts/reel-finish-local.mjs <clip.mp4> <words.json> <out.mp4> [style] [stressed] [look.json | -] [transitions.json | -] [end.json]");
  process.exit(1);
}
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function measure(file) {
  const info = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", file]).toString());
  const video = info.streams.find((s) => s.codec_type === "video");
  return { width: video?.width ?? 0, height: video?.height ?? 0, seconds: Number(info.format.duration), hasAudio: info.streams.some((s) => s.codec_type === "audio") };
}

const dir = mkdtempSync(path.join(os.tmpdir(), "reel-finish-"));
cpSync(path.join(root, "public", "reel-finish"), dir, { recursive: true });
mkdirSync(path.join(dir, "assets", "fonts"), { recursive: true });
cpSync(path.join(root, "src", "fonts", "gilroy", "Gilroy-SemiBold.ttf"), path.join(dir, "assets", "fonts", "Gilroy-SemiBold.ttf"));
cpSync(path.join(root, "src", "fonts", "clash-display", "ClashDisplaySemibold.woff2"), path.join(dir, "assets", "fonts", "ClashDisplaySemibold.woff2"));
cpSync(path.resolve(clip), path.join(dir, "assets", "reel.mp4"));
const made = measure(path.resolve(clip));
const readJson = (file) => (file && file !== "-" ? JSON.parse(readFileSync(path.resolve(file), "utf8")) : null);
/** Copies a picture of the end card beside the page, under the name the worker gives it. */
function asset(file, name) {
  if (!file) return null;
  const as = name + path.extname(file).toLowerCase();
  cpSync(path.resolve(file), path.join(dir, "assets", as));
  return as;
}
const given = readJson(endFile);
const end = given && { ...given, logo: asset(given.logo, "logo"), last: asset(given.last, "last") };
const span = endSpan(end?.kind ?? "none", made.seconds);
writeFileSync(path.join(dir, "index.html"), pageHtml(readFileSync(path.join(dir, "index.template.html"), "utf8"),
  { clipSeconds: made.seconds, total: span.total, endStart: span.start, endSeconds: span.seconds }));
writeFileSync(path.join(dir, "vars.json"), JSON.stringify(renderVars(JSON.parse(readFileSync(path.resolve(wordsFile), "utf8")), style, JSON.parse(stressed), readJson(lookFile), readJson(transitionsFile), end)));

const outFile = path.resolve(out);
const started = Date.now();
const run = spawnSync("npx", ["--yes", "hyperframes@0.9.65", "render", ".", "-c", "index.html", "--variables-file", "vars.json", "-o", "out.mp4", "--fps", "24", "--quality", "draft", "--quiet"],
  { cwd: dir, stdio: "inherit", shell: true, env: { ...process.env, HYPERFRAMES_NO_TELEMETRY: "1" } });
console.log(`render exit ${run.status}, ${((Date.now() - started) / 1000).toFixed(0)} s, folder ${dir}`);
if (run.status === 0) {
  // Rendered inside the temp folder and copied out: a path with a space breaks the npx command line on Windows.
  cpSync(path.join(dir, "out.mp4"), outFile);
  console.log("clip", made, "finished", measure(outFile));
}
process.exit(run.status ?? 1);
