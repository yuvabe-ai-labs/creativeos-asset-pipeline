// THROWAWAY SPIKE: the "reference" page. A reference clip (a Pinterest pin, or an uploaded file)
// is pulled in, shown as it was pulled, read on request, and only added as a concept when a
// person presses the button. Three separate steps, so what each one gives can be judged alone.
//
//   out/refs/<id>.json   what was pulled, its measured cuts and, once read, the reading
//   out/refs/<id>.mp4    the clip itself
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HERE, MAIN_REPO, measureVideo, conceptFromClip } from "./lib.mjs";
import { CATEGORY } from "./inputs.mjs";
import { fetchRenderedHtml } from "./product-from-link.mjs";


export const REFS = join(HERE, "out", "refs");
mkdirSync(REFS, { recursive: true });
export const CLIP_TYPES = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
const MAX_BYTES = 50 * 1024 * 1024;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const stamp = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace("T", "_").replace(/:/g, "-");
const slugOf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "ref";
const safeId = (id) => { if (!/^[\w-]+$/.test(String(id))) throw new Error("That reference could not be found."); return String(id); };
const readJson = (file) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; } };
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();

/** A page's <meta property|name="…" content="…">, whichever order the two attributes come in. */
function meta(html, prop) {
  const p = prop.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]*content=["']([^"']*)["']`, "i"))
    ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${p}["']`, "i"));
  return m ? decode(m[1]) : "";
}

// ffmpeg from the app's own packages, as lib.mjs uses it for measuring cuts.
const FFMPEG = createRequire(join(HERE, "..", "..", "package.json"))("ffmpeg-static");
const ffmpeg = (args) => new Promise((ok) => {
  const proc = spawn(FFMPEG, ["-hide_banner", ...args], { stdio: ["ignore", "ignore", "pipe"] });
  let err = ""; proc.stderr.on("data", (d) => { err += d.toString(); });
  proc.on("error", (e) => ok({ code: -1, err: e.message })); proc.on("close", (code) => ok({ code, err }));
});
const hasSound = async (src) => /Stream #.*Audio:/.test((await ffmpeg(["-i", src])).err);
const videoLinks = (html) => html.split("\\u002F").join("/").split("\\/").join("/").match(/https:\/\/v1\.pinimg\.com\/videos\/[A-Za-z0-9_.\/-]+?\.(?:m3u8|mp4)/g) ?? [];

/**
 * A public pin's video and what its page says about it. The way in is the one already proven in
 * spikes/video-read (fetchPin): open the pin's page with a plain request, take the first video on
 * it (the pin's own; later ones belong to related pins), prefer its 720p file, and use the stream
 * when that file has no sound. Apify is only asked when the plain page shows no video at all.
 */
export async function pullPin(url) {
  let page;
  try { page = new URL(url); } catch { throw new Error("That is not a link."); }
  if (!/(^|\.)(pinterest\.[a-z.]+|pin\.it)$/.test(page.hostname)) throw new Error("That isn't a Pinterest link.");
  const how = [];
  const res = await fetch(page, { headers: { "User-Agent": UA }, redirect: "follow" });
  if (!res.ok) throw new Error(`Pinterest answered ${res.status}. The pin may be private or removed.`);
  let html = await res.text(), links = videoLinks(html);
  how.push(`plain request: ${html.length} characters, ${links.length} video address(es)`);
  if (links.length === 0) {
    const viaApify = await fetchRenderedHtml(res.url || page.href, MAIN_REPO).catch((e) => { how.push(`Apify failed: ${e instanceof Error ? e.message : e}`); return null; });
    if (viaApify) { links = videoLinks(viaApify.html); how.push(`Apify: ${viaApify.html.length} characters, ${links.length} video address(es)`); if (links.length) html = viaApify.html; }
  }
  const found = [...new Set(links)];
  const source = {
    kind: "pin", url: res.url || url, asked: url,
    title: meta(html, "og:title") || (html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "").trim(),
    description: meta(html, "og:description") || meta(html, "description"),
    by: meta(html, "pinterestapp:pinner") || meta(html, "og:site_name"),
    image: meta(html, "og:image"), how, pageChars: html.length, found, tried: [],
  };
  if (links.length === 0) return { bytes: null, ext: null, source };

  const hash = links[0].split("/").pop().split(/[._]/)[0];
  const mine = found.filter((l) => l.includes(hash));
  source.found = mine; source.others = found.length - mine.length;
  const mp4 = mine.find((l) => l.includes("/720p/")) ?? mine.find((l) => l.endsWith(".mp4") && !l.includes("hevc"));
  const hls = mine.find((l) => l.includes("/hls/"));
  const sound = mp4 && hls ? await hasSound(mp4) : true;
  if (mp4 && hls && !sound) source.tried.push({ url: mp4, result: "has no sound, so the stream is used" });
  if (mp4 && sound) {
    const v = await fetch(mp4, { headers: { "User-Agent": UA } });
    if (v.ok) {
      const bytes = Buffer.from(await v.arrayBuffer());
      source.tried.push({ url: mp4, result: "downloaded" }); source.videoUrl = mp4;
      if (bytes.length > MAX_BYTES) throw new Error("That pin's video is over 50 MB.");
      return { bytes, ext: "mp4", source };
    }
    source.tried.push({ url: mp4, result: `answered ${v.status}` });
  }
  if (hls) {
    const dir = mkdtempSync(join(tmpdir(), "spike-pin-"));
    try {
      const file = join(dir, "video.mp4"), out = await ffmpeg(["-v", "error", "-y", "-i", hls, "-c", "copy", file]);
      if (out.code === 0 && existsSync(file)) {
        const bytes = readFileSync(file);
        source.tried.push({ url: hls, result: "stream saved as one file" }); source.videoUrl = hls;
        if (bytes.length > MAX_BYTES) throw new Error("That pin's video is over 50 MB.");
        return { bytes, ext: "mp4", source };
      }
      source.tried.push({ url: hls, result: `the stream could not be saved: ${out.err.trim().slice(-160)}` });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  return { bytes: null, ext: null, source };
}

/** Keeps what was pulled, and measures the clip when there is one. */
export async function keepRef({ bytes, ext, source }) {
  const id = `${stamp()}_${slugOf(source.title || source.file || "ref")}`;
  const ref = { id, at: new Date().toISOString(), source, file: null, sizeMB: null, measured: null, measureError: null, reading: null, addedAs: null };
  if (bytes) {
    writeFileSync(join(REFS, `${id}.${ext}`), bytes);
    ref.file = `/refs/${id}.${ext}`; ref.ext = ext; ref.sizeMB = Math.round((bytes.length / 1048576) * 10) / 10;
    try { ref.measured = await measureVideo(bytes, ext); } catch (e) { ref.measureError = e instanceof Error ? e.message : String(e); }
  }
  writeFileSync(join(REFS, `${id}.json`), JSON.stringify(runsOf(ref), null, 2));
  return ref;
}


/** Every reading of a reference is kept, in order, so readings can be compared. `current` is the
 *  one on show; `reading` and `addedAs` always mirror it, for the code that reads those. */
function runsOf(ref) {
  if (!ref.readings) ref.readings = ref.reading ? [{ at: ref.at, reading: ref.reading, addedAs: ref.addedAs ?? null }] : [];
  if (!(ref.current >= 0 && ref.current < ref.readings.length)) ref.current = ref.readings.length - 1;
  const run = ref.readings[ref.current];
  ref.reading = run?.reading ?? null; ref.addedAs = run?.addedAs ?? null;
  return ref;
}
const saveRef = (ref) => { writeFileSync(join(REFS, `${ref.id}.json`), JSON.stringify(runsOf(ref), null, 2)); return ref; };
export const getRef = (id) => { const ref = readJson(join(REFS, `${safeId(id)}.json`)); if (!ref) throw new Error("That reference could not be found."); return runsOf(ref); };
export const listRefs = () => readdirSync(REFS).filter((f) => f.endsWith(".json")).sort().reverse().map((f) => readJson(join(REFS, f))).filter(Boolean).map(runsOf);

/** A new reading, kept beside the earlier ones. Nothing is added as a concept here. */
export async function readRef(id) {
  const ref = getRef(id);
  if (!ref.file) throw new Error("No video was pulled for this reference, so there is nothing to read.");
  const reading = await conceptFromClip(readFileSync(join(REFS, `${ref.id}.${ref.ext}`)), CLIP_TYPES[ref.ext], ref.ext);
  ref.readings.push({ at: new Date().toISOString(), reading, addedAs: null });
  ref.current = ref.readings.length - 1;
  return saveRef(ref);
}

/** Puts an earlier reading back on show. */
export function pickReading(id, n) {
  const ref = getRef(id);
  if (!(Number.isInteger(n) && n >= 0 && n < ref.readings.length)) throw new Error("That reading could not be found.");
  ref.current = n;
  return saveRef(ref);
}

/** Only now does the reading on show become a concept the main page offers. */
export function addRef(id, conceptsDir) {
  const ref = getRef(id);
  const run = ref.readings[ref.current];
  if (!run) throw new Error("Read the reference first.");
  if (run.addedAs && existsSync(join(conceptsDir, `${run.addedAs}.json`))) return ref;
  const concept = { ...run.reading, id: `${ref.id}${ref.current ? `_r${ref.current + 1}` : ""}_${slugOf(run.reading.name)}`.slice(0, 110), sample: ref.source.url ?? ref.source.file ?? "" };
  writeFileSync(join(conceptsDir, `${concept.id}.json`), JSON.stringify(concept, null, 2));
  copyFileSync(join(REFS, `${ref.id}.${ref.ext}`), join(conceptsDir, `${concept.id}.${ref.ext}`));
  run.addedAs = concept.id;
  return saveRef(ref);
}

export const REF_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Reference to concept</title><style>
:root{--bg:#f7f7f9;--card:#fff;--ink:#14161c;--muted:#646a78;--line:#dfe1e8;--brand:#5829c7;--ok:#1d7a46;--bad:#b3261e}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 "Segoe UI",system-ui,sans-serif}
main{max-width:1040px;margin:0 auto;padding:32px 20px 80px;display:flex;flex-direction:column;gap:18px}
h1{font-size:26px;margin:0}h2{font-size:18px;margin:0}p{margin:0}a{color:var(--brand)}
section{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px 20px;display:flex;flex-direction:column;gap:12px}
.step{font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.muted{color:var(--muted);font-size:14px}.bad{color:var(--bad)}.ok{color:var(--ok)}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.grow{flex:1;min-width:240px}
input[type=url]{padding:9px 11px;border:1px solid var(--line);border-radius:8px;font:inherit;background:#fff;color:inherit}
button{font:inherit;font-weight:600;padding:9px 16px;border-radius:8px;border:1px solid var(--brand);background:var(--brand);color:#fff;cursor:pointer}
button.quiet{background:#fff;color:var(--brand)}button:disabled{opacity:.5;cursor:default}
table{border-collapse:collapse;width:100%;font-size:13.5px}th,td{text-align:left;vertical-align:top;padding:7px 10px 7px 0;border-bottom:1px solid var(--line)}th{color:var(--muted);font-weight:600;white-space:nowrap}
.split{display:grid;grid-template-columns:260px minmax(0,1fr);gap:20px;align-items:start}@media(max-width:760px){.split{grid-template-columns:1fr}}
video,img.poster{width:100%;border-radius:10px;background:#000}
.facts{display:grid;grid-template-columns:8.5rem minmax(0,1fr);gap:6px 14px;font-size:14px}.facts dt{color:var(--muted)}.facts dd{margin:0;overflow-wrap:anywhere}
.past{display:flex;flex-direction:column;gap:6px}.past button{text-align:left;font-weight:400;background:#fff;color:var(--ink);border-color:var(--line)}
details summary{cursor:pointer;color:var(--muted);font-size:14px}code{font:12px/1.5 ui-monospace,Consolas,monospace;overflow-wrap:anywhere}
</style></head><body><main>
<header style="display:flex;flex-direction:column;gap:6px"><h1>Reference to concept</h1><p class="muted">Pull a reference clip in, look at what came with it, then read it and decide whether it is worth adding as a concept. Nothing becomes a concept until you press Add. <a href="/">Back to the reel page</a></p></header>

<section><span class="step">1 · Pull the reference</span><h2>Paste a Pinterest pin, or upload a clip</h2>
  <div class="row"><input class="grow" type="url" id="pin" placeholder="https://www.pinterest.com/pin/…  or  https://pin.it/…"><button id="pull">Pull it</button></div>
  <div class="row"><input type="file" id="file" accept="video/mp4,video/quicktime,video/webm"><button class="quiet" id="upload">Use this clip</button></div>
  <p id="m1" class="muted"></p>
  <details id="pastbox" hidden><summary>References pulled before</summary><div class="past" id="past" style="margin-top:8px"></div></details></section>

<section id="s2" hidden><span class="step">2 · What was pulled</span><h2 id="rtitle"></h2>
  <div class="split"><div id="media"></div><div style="display:flex;flex-direction:column;gap:12px"><dl class="facts" id="facts"></dl>
    <details><summary>Every video address found on the page, and what happened when each was tried</summary><div id="found" style="margin-top:8px;display:flex;flex-direction:column;gap:4px"></div></details></div></div>
  <div class="row"><button id="read">Read how it is shot</button><span id="m2" class="muted">Takes up to a minute. Costs nothing on the video account.</span></div></section>

<section id="s3" hidden><span class="step">3 · The reading</span>
  <div id="runsbox"><b style="font-size:14px">Every reading of this clip</b> <span class="muted">(each "Read it again" adds one; none is thrown away)</span><div class="row" id="runs" style="margin-top:6px;flex-wrap:wrap"></div></div>
  <h2 id="cname"></h2>
  <p class="muted" id="cidea"></p>
  <dl class="facts" id="cfacts"></dl>
  <div><b style="font-size:14px">Shot by shot: the short version</b><table style="margin-top:6px"><thead><tr><th>Beat</th><th>In the clip</th><th>Camera</th><th>Product in frame</th><th>Its job</th></tr></thead><tbody id="simple"></tbody></table></div>
  <details><summary>Everything read for each shot (framing, light, movement, how it begins, what the sample showed, what it changes with)</summary><table style="margin-top:8px"><thead><tr><th>Beat</th><th>Framing</th><th>Light</th><th>Movement</th><th>How it begins</th><th>In the sample</th><th>Changes with</th></tr></thead><tbody id="full"></tbody></table></details>
  <p class="muted" id="notcovered"></p>
  <div class="row"><button id="add">Add as a concept</button><span id="m3" class="muted">It will then be offered in step 3 of the reel page, for every product.</span></div></section>
</main>
<script>
const FIELDS = ${JSON.stringify(CATEGORY.fields)};
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const post = async (path, body) => { const r = await fetch(path, { method: "POST", body: JSON.stringify(body) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
const busy = async (btn, msg, text, fn) => { const was = msg.textContent; btn.disabled = true; msg.className = "muted"; msg.textContent = text; try { await fn(); } catch (e) { msg.className = "bad"; msg.textContent = e.message; btn.disabled = false; return; } btn.disabled = false; if (msg.textContent === text) msg.textContent = was; };
const fact = (k, v) => v ? '<dt>' + esc(k) + '</dt><dd>' + v + '</dd>' : "";
let ref = null;

function show(r) {
  ref = r; const s = r.source;
  $("rtitle").textContent = s.title || s.file || "Untitled reference";
  $("media").innerHTML = r.file ? '<video controls src="' + esc(r.file) + '"></video>' : (s.image ? '<img class="poster" alt="" src="' + esc(s.image) + '">' : "") + '<p class="bad" style="margin-top:8px">No video could be pulled from this pin. It may be a picture pin, or its video address was not one this page knows how to fetch. The list on the right shows what was found.</p>';
  $("facts").innerHTML = fact("From", s.kind === "pin" ? '<a href="' + esc(s.url) + '" target="_blank" rel="noreferrer">' + esc(s.url) + '</a>' : "An uploaded file: " + esc(s.file))
    + fact("Title", esc(s.title)) + fact("Description", esc(s.description)) + fact("By", esc(s.by))
    + fact("How it was opened", esc((s.how || []).join("; "))) + fact("Video file", s.videoUrl ? '<code>' + esc(s.videoUrl) + '</code>' : "") + fact("Size", r.sizeMB ? r.sizeMB + " MB" : "")
    + fact("Length", r.measured ? r.measured.lengthSeconds + " s" : "") + fact("Shots", r.measured ? (r.measured.cuts.length + 1) + (r.measured.cuts.length ? ", cutting at " + r.measured.cuts.join(", ") + " s" : ", one continuous take") : "")
    + (r.measureError ? fact("Cuts", '<span class="bad">could not be measured: ' + esc(r.measureError) + '</span>') : "");
  $("found").innerHTML = s.kind !== "pin" ? '<span class="muted">Not a pin.</span>' : (s.found.length ? s.found.map((u) => '<code>' + esc(u) + '</code>').join("") + (s.others ? '<span class="muted">' + s.others + ' more on the page belong to other pins and were left alone.</span>' : "") : '<span class="muted">None in the ' + s.pageChars + ' characters of the page.</span>')
    + (s.tried.length ? '<b style="font-size:13px;margin-top:8px">Tried</b>' + s.tried.map((t) => '<code>' + esc(t.result) + ' · ' + esc(t.url) + '</code>').join("") : "");
  $("read").disabled = !r.file; $("read").textContent = r.reading ? "Read it again" : "Read how it is shot";
  $("s2").hidden = false; $("s3").hidden = true;
  if (r.reading) showReading(r);
}

function showReading(r) {
  ref = r; const c = r.reading;
  $("cname").textContent = c.name; $("cidea").textContent = c.idea;
  $("cfacts").innerHTML = fact("How the camera tells it", esc(c.cameraStory)) + fact("Pace and look", esc(c.feel)) + fact("On screen", esc(c.onScreen)) + fact("Sound", esc(c.sound))
    + fact("Changes with", esc(c.variables.map((k) => (FIELDS.find((f) => f.key === k) || {}).name || k).join(", ") || "nothing"))
    + fact("As a reel", "about 20 s, give or take 3, in the same rhythm (" + c.beats.map((b) => b.seconds).join(" · ") + " s)");
  $("simple").innerHTML = c.beats.map((b) => '<tr><td>' + esc(b.label) + '</td><td>' + esc(b.at + " s, " + b.sampleSeconds + " s long") + '</td><td>' + esc(b.camera) + '</td><td>' + esc(b.product) + '</td><td>' + esc(b.job) + '</td></tr>').join("");
  $("full").innerHTML = c.beats.map((b) => '<tr><td>' + esc(b.label) + '</td><td>' + esc(b.framing) + '</td><td>' + esc(b.light) + '</td><td>' + esc(b.motion) + '</td><td>' + esc(b.transition) + '</td><td class="muted">' + esc(b.action) + '</td><td>' + esc(b.variables.map((k) => (FIELDS.find((f) => f.key === k) || {}).name || k).join(", ")) + '</td></tr>').join("");
  $("notcovered").textContent = c.notCovered.length ? "The clip also turns on things the category has no detail for: " + c.notCovered.join("; ") + "." : "";
  $("add").disabled = !!r.addedAs; $("add").textContent = r.addedAs ? "Added as a concept" : "Add this reading as a concept";
  $("runs").innerHTML = "";
  r.readings.forEach((run, n) => { const b = document.createElement("button"); b.textContent = "Reading " + (n + 1) + " · " + new Date(run.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + " · " + run.reading.name + " · " + run.reading.beats.length + " shots" + (run.addedAs ? " · added" : "");
    if (n === r.current) { b.disabled = true; b.style.fontWeight = "600"; }
    b.onclick = async () => { try { showReading(await post("/api/ref-pick", { id: r.id, n })); loadPast(); } catch (e) { $("m3").className = "bad"; $("m3").textContent = e.message; } };
    $("runs").append(b); });
  $("read").textContent = "Read it again";
  $("s3").hidden = false;
}

$("pull").onclick = () => busy($("pull"), $("m1"), "Opening the pin and downloading its video…", async () => { show(await post("/api/pin", { url: $("pin").value.trim() })); loadPast(); $("s2").scrollIntoView({ behavior: "smooth" }); });
$("upload").onclick = () => busy($("upload"), $("m1"), "Taking the clip…", async () => {
  const f = $("file").files[0]; if (!f) throw new Error("Choose a clip first.");
  const r = await fetch("/api/ref-upload?name=" + encodeURIComponent(f.name), { method: "POST", body: f }); const j = await r.json(); if (!r.ok) throw new Error(j.error);
  show(j); loadPast(); $("s2").scrollIntoView({ behavior: "smooth" });
});
$("read").onclick = () => busy($("read"), $("m2"), "Watching the clip… up to a minute.", async () => { showReading(await post("/api/ref-read", { id: ref.id })); loadPast(); $("s3").scrollIntoView({ behavior: "smooth" }); });
$("add").onclick = () => busy($("add"), $("m3"), "Adding…", async () => { showReading(await post("/api/ref-add", { id: ref.id })); $("m3").innerHTML = 'Added. It is now in the concept list on <a href="/">the reel page</a>.'; });

async function loadPast() {
  const list = await (await fetch("/api/refs")).json();
  $("pastbox").hidden = !list.length;
  $("past").innerHTML = "";
  for (const r of list) { const b = document.createElement("button"); b.textContent = (r.source.title || r.source.file || r.id) + (r.reading ? " · " + r.readings.length + " reading" + (r.readings.length > 1 ? "s" : "") + ", showing " + r.reading.name : " · not read") + (r.readings.some((x) => x.addedAs) ? " · added" : ""); b.onclick = () => { show(r); $("s2").scrollIntoView({ behavior: "smooth" }); }; $("past").append(b); }
}
loadPast();
</script></body></html>`;
