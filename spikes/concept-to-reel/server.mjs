// THROWAWAY SPIKE (not product code; lives only on the "spike" branch, never merged): a page to walk one product from its link to
// a finished clip, one step at a time, and look at each result.
//
//   node spikes/concept-to-reel/server.mjs      then open http://localhost:4488
//
// Local only: it listens on 127.0.0.1 and the keys stay on this machine. "Make the clip" is the
// one step that spends money: it starts a real Seedance generation on the BytePlus account.
import { createServer } from "node:http";
import { appendFileSync, copyFileSync, createReadStream, existsSync, mkdirSync, writeFileSync, readdirSync, readFileSync, renameSync, statSync } from "node:fs";
import { join, basename, resolve, sep } from "node:path";
import { HERE, VIDEO_MODEL, readProduct, conceptsFor, ideasFor, scriptFor, startClip, clipStatus, makeAvatar, AVATAR_MODEL, seedancePrompt, conceptFromClip, makeOmniClip, MODELS, OMNI_MODEL } from "./lib.mjs";
import { CATEGORY } from "./inputs.mjs";
import { REF_PAGE, REFS, CLIP_TYPES as REF_TYPES, pullPin, keepRef, readRef, addRef, listRefs, pickReading } from "./refs.mjs";

const PORT = Number(process.env.PORT ?? 4488); // a second copy for testing takes another port and leaves running clips to the first
const CLIPS = join(HERE, "out", "clips");
mkdirSync(CLIPS, { recursive: true });

// Every product that is read is kept in out/products/<name>/, so it can be opened again without
// reading its page, and every attempt at it is kept in a dated folder under runs/:
//   product.json            the details as last used        product.as-read.json   as the page gave them
//   avatars/<time>.json|jpg each person made for it
//   runs/<time>_<concept>/  run.json (concept + the details used), ideas.json, scripts.json,
//                           clip-<id>.json (the prompt, pictures and settings sent), clip-<id>.mp4
const PRODUCTS = join(HERE, "out", "products");
mkdirSync(PRODUCTS, { recursive: true });
const slugOf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "product";
const stamp = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace("T", "_").replace(/:/g, "-");
const readJson = (file, or) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return or; } };
const saveJson = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2));
/** A folder named by the page, only ever inside out/products. */
function inside(name) { if (!name) return null; const dir = resolve(PRODUCTS, name); return dir.startsWith(PRODUCTS + sep) && existsSync(dir) ? dir : null; }

// A concept read from a sample clip is kept in out/concepts/ beside a copy of its clip, and is
// offered to every product from then on, ahead of the six typed-in ones.
const CONCEPTS_DIR = join(HERE, "out", "concepts");
mkdirSync(CONCEPTS_DIR, { recursive: true });
const savedConcepts = () => readdirSync(CONCEPTS_DIR).filter((f) => f.endsWith(".json")).sort().reverse().map((f) => readJson(join(CONCEPTS_DIR, f), null)).filter(Boolean);
const CLIP_TYPES = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };
async function readSampleClip(req) {
  const file = new URL(req.url, "http://x").searchParams.get("name") ?? "clip.mp4", ext = (file.split(".").pop() ?? "").toLowerCase();
  if (!CLIP_TYPES[ext]) throw new Error("Upload an mp4, mov or webm clip.");
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > 20 * 1024 * 1024) throw new Error("That clip is over 20 MB. Trim it or export it smaller."); chunks.push(chunk); }
  const bytes = Buffer.concat(chunks), t0 = Date.now();
  if (!bytes.length) throw new Error("That clip is empty.");
  log(`Reading the sample clip ${short(file, 60)} (${(size / 1048576).toFixed(1)} MB): measuring its cuts, then watching it…`);
  const concept = await conceptFromClip(bytes, CLIP_TYPES[ext], ext);
  concept.id = `${stamp()}_${slugOf(concept.name)}`; concept.sample = file;
  saveJson(join(CONCEPTS_DIR, `${concept.id}.json`), concept);
  writeFileSync(join(CONCEPTS_DIR, `${concept.id}.${ext}`), bytes);
  log(`Concept "${concept.name}" drafted from it: ${concept.beats.length} shots over ${concept.lengthSeconds} s${concept.measured ? "" : " (cuts could not be measured; the times are the model's own)"}, ${concept.onScreen} on screen, ${concept.sound}, changes with ${concept.variables.join(", ") || "nothing"}. Kept in out/concepts/${concept.id}.json (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  for (const b of concept.beats) log(`    ${b.label} ${b.seconds}s · ${b.camera} · product: ${b.product}`);
  return concept;
}

function saveProduct(product, asRead = false) {
  product.slug = slugOf(product.slug || product.name);
  const dir = join(PRODUCTS, product.slug);
  mkdirSync(join(dir, "runs"), { recursive: true });
  saveJson(join(dir, "product.json"), { ...product, savedAt: new Date().toISOString() });
  if (asRead) saveJson(join(dir, "product.as-read.json"), product);
  return product;
}
/** The newest avatar, while the video model will still take it: it trusts the picture model's own
 *  link, and that link stops working a day after the picture was made. */
function latestAvatar(slug) {
  const dir = join(PRODUCTS, slug, "avatars");
  if (!existsSync(dir)) return null;
  const last = readdirSync(dir).filter((f) => f.endsWith(".json")).sort().pop();
  const a = last && readJson(join(dir, last), null);
  return a && Date.now() - new Date(a.at).getTime() < 20 * 3600 * 1000 ? a : null;
}
function runsOf(slug) {
  const root = join(PRODUCTS, slug, "runs");
  if (!existsSync(root)) return [];
  return readdirSync(root).sort().reverse().map((name) => {
    const dir = join(root, name), run = readJson(join(dir, "run.json"), {});
    return {
      name, at: run.at, concept: run.concept,
      ideas: readJson(join(dir, "ideas.json"), []).map((i) => i.line),
      scripts: readJson(join(dir, "scripts.json"), []).map((x) => ({ idea: x.idea?.line, total: x.total, vo: x.vo, problems: x.problems })),
      clips: readdirSync(dir).filter((f) => /^clip-.*\.json$/.test(f)).map((f) => {
        const id = f.slice(5, -5), note = readJson(join(dir, f), {});
        return { id, idea: note.idea, resolution: note.resolution, error: note.error, file: existsSync(join(CLIPS, `${id}.mp4`)) ? `/clips/${id}.mp4` : null };
      }),
    };
  });
}
/** What was asked of the video model, kept in the clip's run folder and updated as it ends. */
function recordClip(id, note) {
  const dir = inside(note?.run);
  if (dir) saveJson(join(dir, `clip-${id}.json`), note);
  return dir;
}

/** A finished clip is copied here at once: the vendor's own link stops working after a day. */
async function keep(id, videoUrl, note) {
  const file = join(CLIPS, `${id}.mp4`);
  if (!existsSync(file)) {
    writeFileSync(file, Buffer.from(await (await fetch(videoUrl)).arrayBuffer()));
    writeFileSync(join(CLIPS, `${id}.json`), JSON.stringify(note, null, 2));
    const dir = recordClip(id, note);
    if (dir) copyFileSync(file, join(dir, `clip-${id}.mp4`));
  }
  return `/clips/${id}.mp4`;
}
// One line per thing the server does: printed in the terminal, kept in out/server.log, and shown
// on the page (the last 200).
const LOG_FILE = join(HERE, "out", "server.log");
const lines = [];
function log(text, bad = false) {
  const line = `${new Date().toLocaleTimeString("en-GB")}  ${text}`;
  (bad ? console.error : console.log)(line);
  lines.push({ line, bad }); if (lines.length > 200) lines.shift();
  try { appendFileSync(LOG_FILE, line + "\n"); } catch { /* the log file is a convenience */ }
}
const short = (s, n = 70) => (s.length > n ? s.slice(0, n) + "…" : s);
const seen = new Map(); // task id → the last status logged, so a waiting clip logs once per change

/** What each step is called in the log, and what it says when it finishes. */
const STEPS = {
  "/api/product": { start: (b) => `Reading the page ${short(b.url, 90)}`, done: (o) => `Read "${short(o.name, 50)}": ${o.evidence.filter((e) => e.state === "page").length} answers on the page, ${o.evidence.filter((e) => e.state === "suggested").length} guessed, ${o.evidence.filter((e) => e.state === "not found").length} thrown out, ${o.pictures.length} pictures` },
  "/api/concepts": { start: () => "Working out which concepts fit", done: (o) => `${o.filter((c) => !c.blocked).length} of ${o.length} concepts fit${o.some((c) => c.blocked) ? ` (not: ${o.filter((c) => c.blocked).map((c) => `${c.name}, ${c.blocked}`).join("; ")})` : ""}` },
  "/api/ideas": { start: (b) => `Writing ideas for ${b.concept.name}, ${b.mode === "variables" ? "by variables (the way before)" : "by angle, on the full shot sheet"}${b.seeds?.length ? `, from ${b.seeds.length} seed(s): ${b.seeds.map((x) => `"${short(x, 60)}"`).join("; ")}` : ", with no seed"}`, done: (o) => `${o.ideas.length} ideas, ${o.ideas.filter((i) => i.problems.length).length} broke a rule. This run is kept in out/products/${o.run}` },
  "/api/pin": { start: (b) => `Pulling the pin ${short(b.url ?? "", 90)}`, done: (o) => `Pin pulled: "${short(o.source.title || "untitled", 50)}", ${o.source.found.length} video address(es) on the page, ${o.file ? `clip downloaded (${o.sizeMB} MB${o.measured ? `, ${o.measured.lengthSeconds} s, ${o.measured.cuts.length + 1} shots` : ""})` : "no clip could be downloaded"}. Kept in out/refs/${o.id}.json` },
  "/api/ref-read": { start: (b) => `Reading the reference ${b.id}`, done: (o) => `Read as "${o.reading.name}": ${o.reading.beats.length} shots, ${o.reading.onScreen} on screen, ${o.reading.sound}. Reading ${o.readings.length} of this clip, kept with the earlier ones. Not added as a concept yet` },
  "/api/ref-add": { start: (b) => `Adding the reference ${b.id} as a concept`, done: (o) => `Added as the concept ${o.addedAs}` },
  "/api/open": { start: (b) => `Opening the saved product ${b.slug}`, done: (o) => `Opened "${short(o.product.name, 50)}": ${o.runs.length} earlier run(s)${o.avatar ? ", its last avatar can still be used" : ""}` },
  "/api/script": { start: (b) => `Writing the script for "${short(b.idea.line)}"`, done: (o) => `Script: ${o.total} s, ${o.vo} spoken words, ${o.problems.length ? o.problems.join("; ") : "fits the rules"}` },
  "/api/avatar": { start: (b) => `PAID (one picture): making the avatar with ${AVATAR_MODEL}: "${short(b.prompt)}"`, done: () => "Avatar made" },
  "/api/prompt": { start: (b) => `Writing the video model's prompt for "${short(b.idea ?? "")}" (${b.avatar ? "avatar + " : ""}${Math.min(b.pictures.length, b.avatar ? 3 : 4)} product picture(s))`, done: (o) => `Prompt written: ${o.prompt.length} characters, ${o.images.length} picture(s)` },
  "/api/clip": { start: (b) => `PAID: starting a ${b.seconds} s clip on ${(MODELS[b.provider] ?? MODELS.seedance).name} at ${b.resolution} with ${Math.min(b.images.length, (MODELS[b.provider] ?? MODELS.seedance).images)} picture(s) for "${short(b.idea ?? "")}"`, done: (o) => (o.id.startsWith("omni-") ? `Gemini is making it (${o.id}). It answers once, with the finished clip; do not stop this server until then` : o.id.startsWith("fal-") ? `fal took the HappyWan request: ${o.id}` : `Seedance took the request: task ${o.id}`) },
};

const notes = new Map(); // task id → what was asked for, saved beside the clip
const omniJobs = new Map(); // a Gemini clip's id → { status, tokens, error } while this server runs

const api = {
  "/api/product": async ({ url }) => saveProduct(await readProduct(url), true),
  "/api/open": async ({ slug }) => {
    const dir = inside(slugOf(slug)), product = dir && readJson(join(dir, "product.json"), null);
    if (!product) throw new Error("That saved product could not be opened.");
    return { product, avatar: latestAvatar(product.slug), runs: runsOf(product.slug) };
  },
  "/api/pin": async ({ url }) => keepRef(await pullPin(url)),
  "/api/ref-read": async ({ id }) => readRef(id),
  "/api/ref-add": async ({ id }) => addRef(id, CONCEPTS_DIR),
  "/api/ref-pick": async ({ id, n }) => pickReading(id, n),
  "/api/concepts": async ({ product, mode }) => { saveProduct(product); return conceptsFor(product, savedConcepts(), mode === "variables" ? "variables" : "angle"); },
  "/api/ideas": async ({ product, concept, mode, seeds }) => {
    const ideas = await ideasFor(product, concept, mode === "variables" ? "variables" : "angle", Array.isArray(seeds) ? seeds : []);
    saveProduct(product);
    const run = `${product.slug}/runs/${stamp()}_${slugOf(concept.name)}`, dir = join(PRODUCTS, run);
    mkdirSync(dir, { recursive: true });
    saveJson(join(dir, "run.json"), { concept: concept.name, at: new Date().toISOString(), product });
    saveJson(join(dir, "ideas.json"), ideas);
    return { ideas, run };
  },
  "/api/script": async ({ product, concept, idea, run, provider }) => {
    const out = await scriptFor(product, concept, idea, provider);
    const dir = inside(run);
    // Read and written in one go with nothing awaited between, so three scripts finishing together all land.
    if (dir) saveJson(join(dir, "scripts.json"), [...readJson(join(dir, "scripts.json"), []), { idea, ...out, at: new Date().toISOString() }]);
    return out;
  },
  "/api/avatar": async ({ prompt, slug }) => {
    const out = await makeAvatar(prompt);
    const home = slug && inside(slugOf(slug));
    if (home) {
      const dir = join(home, "avatars"), name = stamp();
      mkdirSync(dir, { recursive: true });
      saveJson(join(dir, `${name}.json`), { prompt, url: out.url, model: AVATAR_MODEL, at: new Date().toISOString() });
      try { writeFileSync(join(dir, `${name}.jpg`), Buffer.from(await (await fetch(out.url)).arrayBuffer())); } catch { /* the copy is only for looking at later */ }
    }
    return out;
  },
  "/api/prompt": async ({ script, concept, productName, avatar, pictures, direction, provider }) => {
    const most = (MODELS[provider] ?? MODELS.seedance).images;
    const sent = avatar ? [avatar, ...pictures.slice(0, most - 1)] : pictures.slice(0, most);
    const assets = sent.map((u, i) => ({ kind: avatar && i === 0 ? "person" : "product" }));
    const { prompt, seconds } = await seedancePrompt({ script, concept, productName, assets, direction, provider });
    log(`    written for ${(MODELS[provider] ?? MODELS.seedance).name}, ${seconds} s:`);
    for (const l of prompt.split("\n")) if (l.trim()) log("    " + l);
    return { prompt, images: sent, seconds };
  },
  "/api/clip": async (body) => {
    if (String(body.provider).startsWith("omni")) {
      // Gemini answers once, with the finished clip, so the request runs on here while the page polls.
      const id = `omni-${stamp()}-${Math.random().toString(36).slice(2, 6)}`;
      const note = { ...body, model: OMNI_MODEL, at: new Date().toISOString() };
      saveJson(join(CLIPS, `${id}.json`), note);
      recordClip(id, note);
      omniJobs.set(id, { status: "running" });
      makeOmniClip(body, (step) => log(`Clip ${id}: ${step}`)).then((out) => {
        const done = { ...note, tokens: out.tokens, interaction: out.interaction, seconds: out.seconds };
        writeFileSync(join(CLIPS, `${id}.mp4`), out.bytes);
        saveJson(join(CLIPS, `${id}.json`), done);
        const dir = recordClip(id, done);
        if (dir) copyFileSync(join(CLIPS, `${id}.mp4`), join(dir, `clip-${id}.mp4`));
        omniJobs.set(id, { status: "succeeded", tokens: out.tokens });
        log(`Clip ${id}: succeeded${out.tokens ? `, ${out.tokens.toLocaleString("en-GB")} tokens billed` : ""}. Saved to out/clips/${id}.mp4${note.run ? ` and to out/products/${note.run}` : ""}`);
      }, (e) => {
        const error = e instanceof Error ? e.message : String(e);
        // A later step failed: what the earlier steps made was paid for, so it is kept.
        if (e?.partial) try { writeFileSync(join(CLIPS, `${id}-first-part.mp4`), e.partial.bytes); log(`Clip ${id}: the part that was made is saved as out/clips/${id}-first-part.mp4`); } catch { /* keeping it is a convenience */ }
        omniJobs.set(id, { status: "failed", error });
        recordClip(id, { ...note, error });
        try { renameSync(join(CLIPS, `${id}.json`), join(CLIPS, `${id}.failed.json`)); } catch { /* the note is a convenience */ }
        log(`Clip ${id}: failed: ${error}`, true);
      });
      return { id };
    }
    const id = await startClip(body);
    const note = { ...body, model: MODELS[body.provider]?.fal ?? VIDEO_MODEL, at: new Date().toISOString() };
    notes.set(id, note);
    // Written at once, so a clip that is paid for is never lost if this server stops (see resume()).
    writeFileSync(join(CLIPS, `${id}.json`), JSON.stringify(note, null, 2));
    recordClip(id, note);
    return { id };
  },
  "/api/clip-status": async ({ id }) => {
    if (String(id).startsWith("omni-")) {
      const job = omniJobs.get(id) ?? (existsSync(join(CLIPS, `${basename(String(id))}.mp4`)) ? { status: "succeeded" } : { status: "failed", error: "This server was restarted while Gemini was making the clip, so its answer was lost. It may still have been billed." });
      return { ...job, file: `/clips/${id}.mp4` };
    }
    const s = await clipStatus(id);
    if (seen.get(id) !== s.status) {
      seen.set(id, s.status);
      log(`Clip ${id}: ${s.status}${s.tokens ? `, ${s.tokens.toLocaleString("en-GB")} tokens billed` : ""}${s.error ? `: ${s.error}` : ""}`, s.status === "failed" || s.status === "cancelled");
    }
    const note = notes.get(id) ?? readJson(join(CLIPS, `${id}.json`), {});
    if (s.status === "succeeded" && s.videoUrl) { const had = existsSync(join(CLIPS, `${id}.mp4`)); s.file = await keep(id, s.videoUrl, { ...note, tokens: s.tokens }); if (!had) log(`Clip ${id}: saved to out/clips/${id}.mp4${note.run ? ` and to out/products/${note.run}` : ""}`); }
    if (s.status === "failed" || s.status === "cancelled") recordClip(id, { ...note, error: s.error ?? s.status });
    return s;
  },
};

/** Clips that were started but never fetched (the server stopped, or the page was closed) are
 *  picked up again here and saved when they finish. */
async function resume() {
  // A Gemini clip cannot be picked up again: its one answer went to the server that asked.
  for (const f of readdirSync(CLIPS).filter((f) => f.startsWith("omni-") && f.endsWith(".json") && !f.endsWith(".failed.json") && !existsSync(join(CLIPS, f.replace(/\.json$/, ".mp4"))))) {
    log(`Clip ${f.replace(/\.json$/, "")}: the server stopped while Gemini was making it, so its answer was lost. It may still have been billed.`, true);
    renameSync(join(CLIPS, f), join(CLIPS, f.replace(/\.json$/, ".failed.json")));
  }
  const waiting = readdirSync(CLIPS).filter((f) => f.endsWith(".json") && !f.endsWith(".failed.json") && !existsSync(join(CLIPS, f.replace(/\.json$/, ".mp4")))).map((f) => f.replace(/\.json$/, ""));
  for (const id of waiting) (async () => {
    log(`Picking up clip ${id}, started before this server did`);
    for (;;) {
      try {
        const s = await clipStatus(id);
        if (seen.get(id) !== s.status) { seen.set(id, s.status); log(`Clip ${id}: ${s.status}${s.tokens ? `, ${s.tokens.toLocaleString("en-GB")} tokens billed` : ""}${s.error ? `: ${s.error}` : ""}`, s.status === "failed"); }
        if (s.status === "succeeded" && s.videoUrl) { let note = {}; try { note = JSON.parse(readFileSync(join(CLIPS, `${id}.json`), "utf8")); } catch { /* no note */ } await keep(id, s.videoUrl, { ...note, tokens: s.tokens }); log(`Clip ${id}: saved to out/clips/${id}.mp4. It is under "Clips on this computer" on the page.`); return; }
        if (s.status === "failed" || s.status === "cancelled") { recordClip(id, { ...readJson(join(CLIPS, `${id}.json`), {}), error: s.error ?? s.status }); writeFileSync(join(CLIPS, `${id}.failed`), s.error ?? s.status); renameSync(join(CLIPS, `${id}.json`), join(CLIPS, `${id}.failed.json`)); return; }
      } catch (e) { log(`Clip ${id}: could not ask about it (${e instanceof Error ? e.message : e}); trying again`, true); }
      await new Promise((ok) => setTimeout(ok, 8000));
    }
  })();
}

createServer(async (req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  try {
    if (req.method === "GET" && path === "/") return res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(PAGE);
    if (req.method === "GET" && path === "/ref") return res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(REF_PAGE);
    if (req.method === "GET" && path === "/api/refs") return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(listRefs()));
    if (req.method === "GET" && path.startsWith("/refs/")) {
      const file = join(REFS, basename(path)), type = REF_TYPES[file.split(".").pop()];
      if (!type || !existsSync(file)) return res.writeHead(404).end();
      res.writeHead(200, { "Content-Type": type, "Content-Length": statSync(file).size });
      return createReadStream(file).pipe(res);
    }
    if (req.method === "POST" && path === "/api/ref-upload") {
      const name = new URL(req.url, "http://x").searchParams.get("name") ?? "clip.mp4", ext = (name.split(".").pop() ?? "").toLowerCase();
      let out;
      try {
        if (!REF_TYPES[ext]) throw new Error("Upload an mp4, mov or webm clip.");
        const chunks = []; let size = 0;
        for await (const chunk of req) { size += chunk.length; if (size > 50 * 1024 * 1024) throw new Error("That clip is over 50 MB. Trim it or export it smaller."); chunks.push(chunk); }
        out = await keepRef({ bytes: Buffer.concat(chunks), ext, source: { kind: "upload", file: name, found: [], tried: [] } });
        log(`Reference clip taken: ${short(name, 60)} (${out.sizeMB} MB${out.measured ? `, ${out.measured.lengthSeconds} s, ${out.measured.cuts.length + 1} shots` : ", cuts not measured"}). Kept in out/refs/${out.id}.json`);
      } catch (e) { log(`FAILED ${path}: ${e instanceof Error ? e.message : String(e)}`, true); throw e; }
      return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(out));
    }
    if (req.method === "GET" && path.startsWith("/clips/")) {
      const file = join(CLIPS, basename(path));
      if (!existsSync(file)) return res.writeHead(404).end();
      res.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": statSync(file).size });
      return createReadStream(file).pipe(res);
    }
    if (req.method === "GET" && path === "/api/log") return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(lines));
    if (req.method === "GET" && path === "/api/products") {
      const list = readdirSync(PRODUCTS).map((slug) => ({ slug, p: readJson(join(PRODUCTS, slug, "product.json"), null) })).filter((x) => x.p)
        .map(({ slug, p }) => ({ slug, name: p.name, savedAt: p.savedAt, runs: runsOf(slug).length })).sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
      return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(list));
    }
    if (req.method === "GET" && path === "/api/clips") {
      const made = readdirSync(CLIPS).filter((f) => f.endsWith(".mp4")).map((f) => ({ file: `/clips/${f}`, at: statSync(join(CLIPS, f)).mtimeMs })).sort((a, b) => b.at - a.at);
      return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(made));
    }
    if (req.method === "POST" && path === "/api/concept-from-clip") {
      let out;
      try { out = await readSampleClip(req); } catch (e) { log(`FAILED ${path}: ${e instanceof Error ? e.message : String(e)}`, true); throw e; }
      return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(out));
    }
    if (req.method === "POST" && api[path]) {
      let raw = ""; for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw || "{}"), step = STEPS[path], t0 = Date.now();
      if (step) log(step.start(body) + "…");
      let out;
      try { out = await api[path](body); } catch (e) { log(`FAILED ${path}: ${e instanceof Error ? e.message : String(e)}`, true); throw e; }
      if (step) log(`${step.done(out)} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
      return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(out));
    }
    res.writeHead(404).end();
  } catch (e) {
    res.writeHead(500, { "Content-Type": "application/json" }).end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }));
  }
}).listen(PORT, "127.0.0.1", () => { log(`Server started. Open http://localhost:${PORT}. This log is also in ${LOG_FILE}`); if (!process.env.PORT) resume(); });

const FIELDS = JSON.stringify(CATEGORY.fields);
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Link to reel</title><style>
:root{--bg:#f7f7f9;--card:#fff;--ink:#14161c;--muted:#646a78;--line:#dfe1e8;--brand:#5829c7;--ok:#1d7a46;--bad:#b3261e}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 "Segoe UI",system-ui,sans-serif}
main{max-width:1040px;margin:0 auto;padding:28px 20px 320px;display:flex;flex-direction:column;gap:18px}
h1{margin:0;font-size:24px}h2{margin:0;font-size:17px}p{margin:0}.muted{color:var(--muted)}.bad{color:var(--bad)}.ok{color:var(--ok)}
section{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px;display:flex;flex-direction:column;gap:12px}
section[hidden]{display:none}.step{color:var(--brand);font-weight:600;font-size:13px}
input[type=url],input[type=text],textarea,select{font:inherit;padding:7px 10px;border:1px solid var(--line);border-radius:8px;width:100%;background:#fff;color:inherit}
textarea{min-height:74px;resize:vertical}td textarea{min-height:64px;font-size:13.5px;padding:5px 7px}td input[type=number]{font:inherit;width:3.4rem;padding:5px 6px;border:1px solid var(--line);border-radius:8px;background:#fff;color:inherit}button{font:inherit;font-weight:600;padding:8px 14px;border-radius:8px;border:1px solid var(--brand);background:var(--brand);color:#fff;cursor:pointer}
button.quiet{background:#fff;color:var(--brand)}button:disabled{opacity:.5;cursor:default}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.grow{flex:1;min-width:240px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}label{display:flex;flex-direction:column;gap:4px;font-weight:600;font-size:14px}label small{font-weight:400;color:var(--muted)}
.pics{display:flex;gap:10px;flex-wrap:wrap}.pics label{flex-direction:row;align-items:flex-start;gap:6px;font-weight:400}.pics img{width:92px;height:92px;object-fit:cover;border-radius:8px;border:1px solid var(--line)}
.choice{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid var(--line);border-radius:10px;font-weight:400;flex-direction:row}
.choice b{font-weight:600}.choice.off{opacity:.55}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{text-align:left;vertical-align:top;padding:6px 8px;border-top:1px solid var(--line)}th{color:var(--muted);border-top:0}
.reel{border:1px solid var(--line);border-radius:10px;padding:14px;display:flex;flex-direction:column;gap:10px;background:var(--bg)}
.split{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:16px;align-items:start}@media(max-width:760px){.split{grid-template-columns:1fr}}
#log{position:fixed;right:16px;bottom:16px;width:min(560px,calc(100vw - 32px));background:#14161c;color:#e8eaf0;border-radius:12px;padding:12px 14px;box-shadow:0 8px 24px rgba(11,15,25,.25);display:flex;flex-direction:column;gap:8px;z-index:5}
#log pre{background:transparent;border:0;color:inherit;padding:0;max-height:230px;overflow:auto}#log pre .bad{color:#ff9a8f}#log.shut pre{display:none}#log button{background:transparent;color:#cfc4ff;border-color:#4b4f5c}
video{width:100%;border-radius:10px;background:#000}pre{white-space:pre-wrap;font:12px/1.5 ui-monospace,Consolas,monospace;background:#fff;border:1px solid var(--line);border-radius:8px;padding:10px;margin:0}
.cell{min-width:3ch;padding:2px 4px;margin:-2px -4px;border-radius:4px;cursor:text;white-space:pre-wrap;text-decoration:underline dotted transparent 2px;text-underline-offset:4px;transition:background .2s,text-decoration-color .2s}
.cell:hover{text-decoration-color:rgba(88,41,199,.5);background:rgba(88,41,199,.05)}.cell:focus{outline:2px solid rgba(88,41,199,.35);background:#fff;text-decoration-color:transparent}.cell:empty::before{content:"add";color:var(--muted);font-style:italic}
.sheet td{font-size:13.5px}.sheet select{border:0;background:transparent;padding:2px;width:auto;cursor:pointer}.sheet .fixed .cell{color:var(--muted)}
button.chip{background:transparent;color:var(--brand);border:1px dashed rgba(88,41,199,.4);font-weight:600}button.chip:hover{background:rgba(88,41,199,.05)}
#shade{position:fixed;inset:0;background:rgba(11,15,25,.35);z-index:8}#shade[hidden],#drawer[hidden]{display:none}
#drawer{position:fixed;top:0;right:0;bottom:0;width:min(1180px,96vw);background:var(--card);border-left:1px solid var(--line);box-shadow:-8px 0 24px rgba(11,15,25,.12);z-index:9;padding:20px;overflow:auto;display:flex;flex-direction:column;gap:14px}
</style></head><body><main>
<header><h1>Link to reel</h1><p class="muted">One product, from its page to a finished clip. Each step waits for you, and you can fix what a step wrote before the next one uses it. Only "Make the clip" spends money.</p></header>

<section><span class="step">1 · The product</span><h2>Paste the product's page</h2>
  <div class="row"><input class="grow" type="url" id="url" placeholder="https://…" value="https://www.purplle.com/product/dermdoc-2-percentage-kojic-acid-glow-fusion-formula-night-cream-50-gm-17"><button id="read">Read the page</button></div>
  <div class="row" id="savedrow" hidden><select id="saved" class="grow"></select><button class="quiet" id="open">Open this saved product</button></div>
  <p class="muted">Every product you read is saved on this computer with whatever you change in it, so you can open it again and try other concepts, ideas and clips on the same details.</p><p id="m1" class="muted"></p></section>

<section id="s2" hidden><span class="step">2 · Its details</span><h2 id="pname"></h2>
  <p class="muted">Read from the page. Change anything that is wrong or thin: one value per line where a box takes several. Who, Moment of use and Visible on camera are what make ideas differ, and a shop page rarely has them.</p>
  <div class="grid" id="fields"></div>
  <label>What a reel may say about it <small>one claim per line; the scripts are told to claim nothing else</small><textarea id="maysay"></textarea></label>
  <div><b style="font-size:14px">Pictures to show the video model</b> <span class="muted">(tick up to 4; a picture with a real person's face is refused, and plain shots of the pack work best)</span><div class="pics" id="pics"></div></div>
  <div class="row"><button id="toconcepts">Use these details</button></div></section>

<section id="s3" hidden><span class="step">3 · The concept</span><h2>Pick a concept</h2>
  <p class="muted">A concept is a way of shooting: its shots, their order, camera and light. These fit this product.</p>
  <div id="concepts" style="display:flex;flex-direction:column;gap:8px"></div>
  <div class="row"><button class="chip" id="addconcept">+ Add a concept from a clip or a pin</button></div>
  <details id="unfitbox" hidden><summary class="muted" id="unfitsum"></summary><div id="unfit" style="display:flex;flex-direction:column;gap:8px;margin-top:8px"></div></details>
  <div id="draft"></div>
  <select id="ideamode" hidden><option value="angle" selected>angle</option><option value="variables">variables</option></select>
  <div class="row"><label style="flex-direction:row;align-items:center;gap:8px;font-weight:400">Video model <select id="model" style="width:auto"><option value="seedance">Seedance 2.5 · about 20 s</option><option value="omni">Gemini Omni 1.2 · 15 s, one step</option><option value="omni-long">Gemini Omni 1.2 extended · about 20 s, two steps</option><option value="happywan">HappyWan · about 20 s</option><option value="happywan-prime">HappyWan Prime · about 20 s</option></select></label><span class="muted">Scripts are timed for this model and the prompt is written in its own form. Change it and write the scripts again to compare.</span></div>
  <label style="font-weight:400" id="seedbox"><b style="font-size:14px">Seed</b> <small>optional. One line of story per line: a situation, a tension, a surprise. With several lines, each idea is built on a different one. Leave it empty to see what comes out without a seed.</small><textarea id="seed" style="min-height:74px" placeholder="She is late, and does it in the lift mirror.&#10;One hand is holding the baby.&#10;It ends on something playful that has nothing to do with skincare."></textarea></label>
  <div class="row"><button id="mkideas">Write ideas</button><span id="m3" class="muted"></span></div></section>

<section id="s4" hidden><span class="step">4 · Ideas</span><h2>Tick up to 3</h2><div id="ideas" style="display:flex;flex-direction:column;gap:8px"></div>
  <div class="row"><button id="mkscripts">Write the scripts</button><button class="quiet" id="moreideas">Other ideas</button><span id="m4" class="muted"></span></div></section>

<section id="s5" hidden><span class="step">5 · Scripts and clips</span><h2>Check each script, then make its clip</h2><p class="muted">Click any cell to change it. The video model's prompt is put together from the table as it stands before a clip is made.</p>
  <div class="row"><label style="flex-direction:row;align-items:center;gap:8px;font-weight:400">Quality <select id="res" style="width:auto"><option>480p</option><option selected>720p</option><option>1080p</option></select></label><span class="muted">Each clip is one generation and costs real money: on the BytePlus account for Seedance, on the Google account for Gemini. Lower quality costs less. Clips come with natural sounds and any voice, but no music.</span></div>
  <div class="reel" id="avbox" hidden><h2>The person on screen</h2>
    <p class="muted">Seedance refuses a photo of a real person, so for Seedance the person is made here first and then shown to it. Gemini and HappyWan take a photo, so for them you can instead pick a picture of a person from the product's page below. Without either, the model invents a person from the script's words. One person is used for every clip.</p>
    <div id="photobox"></div>
    <p class="muted" id="avnote"></p><div class="split"><div style="display:flex;flex-direction:column;gap:8px"><textarea id="avprompt"></textarea><div class="row"><button id="mkavatar">Make the avatar</button><span id="mav" class="muted">Costs one picture on the BytePlus account.</span></div></div><div id="avslot"></div></div></div>
  <div id="reels" style="display:flex;flex-direction:column;gap:14px"></div></section>

<section id="sruns" hidden><span class="step">Earlier runs</span><h2>What this product has made before</h2><p class="muted" id="runsat"></p><div id="runs" style="display:flex;flex-direction:column;gap:14px"></div></section>

<section><span class="step">Made so far</span><h2>Clips on this computer</h2><div class="pics" id="made"><span class="muted">None yet.</span></div></section>
</main>
<div id="shade" hidden></div>
<aside id="drawer" hidden aria-label="Add a concept">
  <div class="row" style="justify-content:space-between"><div><span class="step">Add a concept</span><h2>From a clip you like</h2></div><button class="quiet" id="dclose">Close</button></div>
  <p class="muted">Paste a Pinterest pin or choose a clip. It is pulled and then read for how it tells its story with the camera. It is a seed, not a copy: your product, person and place replace the sample's. Reading costs nothing on the video accounts.</p>
  <div class="row"><input class="grow" type="url" id="dpin" placeholder="https://www.pinterest.com/pin/…"><button id="dpull">Pull and read</button></div>
  <div class="row"><input type="file" id="dfile" accept="video/mp4,video/quicktime,video/webm"><button class="quiet" id="dupload">Read this clip</button></div>
  <p id="dm" class="muted"></p>
  <div id="dpulled"></div>
  <div id="dreading" style="display:flex;flex-direction:column;gap:8px"></div>
  <div class="row"><button id="dadd" hidden>Add as a concept and use it</button><button class="quiet" id="dagain" hidden>Read it again</button><a href="/ref" target="_blank" class="muted">Open the reference page to compare readings</a></div>
</aside>
<aside id="log"><div class="row" style="justify-content:space-between"><b>Server log</b><button class="quiet" id="logtoggle" style="padding:2px 10px">Hide</button></div><pre id="loglines"></pre></aside>
<script>
const FIELDS = ${FIELDS};
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const post = async (path, body) => { const r = await fetch(path, { method: "POST", body: JSON.stringify(body) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
const busy = async (btn, msg, text, fn) => { btn.disabled = true; msg.className = "muted"; msg.textContent = text; try { await fn(); msg.textContent = ""; } catch (e) { msg.className = "bad"; msg.textContent = e.message; } btn.disabled = false; };
let product = null, concepts = [], concept = null, ideas = [], avatar = null, run = null;
function showAvatar(url) {
  avatar = url;
  $("avslot").innerHTML = '<img src="' + esc(avatar) + '" alt="The avatar" style="width:100%;border-radius:10px;border:1px solid var(--line)"><label class="choice" style="margin-top:8px"><input type="checkbox" id="useav" checked><span>Use this person in the clips</span></label>';
  $("mkavatar").textContent = "Make another";
}
$("mkavatar").onclick = () => busy($("mkavatar"), $("mav"), "Making the avatar… about 20 seconds.", async () => {
  showAvatar((await post("/api/avatar", { prompt: $("avprompt").value, slug: product.slug })).url);
});
const avatarOn = () => avatar && $("useav")?.checked;
// A photo of a person from the product's page: any model but Seedance takes one as the avatar.
let photo = null;
const photoOk = () => $("model").value !== "seedance";
const person = () => (photoOk() && photo ? photo : avatarOn() ? avatar : null);
function showPhotos() {
  const pics = product ? product.pictures : [];
  if (photo && !pics.includes(photo)) photo = null;
  $("photobox").innerHTML = !pics.length ? "" : !photoOk()
    ? '<p class="muted">' + (photo ? "The picture you picked as the person is not sent to Seedance; the made avatar is used instead, if there is one." : "Picking a picture of a person from the page is offered for Gemini and HappyWan only.") + '</p>'
    : '<b style="font-size:14px">Or use a picture from the page as the person</b> <span class="muted">(it replaces the made avatar, and is sent first)</span><div class="pics" style="margin:6px 0 10px"><label><input type="radio" name="photo" value=""' + (photo ? "" : " checked") + '><span>None</span></label>'
      + pics.map((u) => '<label><input type="radio" name="photo" value="' + esc(u) + '"' + (photo === u ? " checked" : "") + '><img src="' + esc(u) + '" alt=""></label>').join("") + '</div>';
}
$("photobox").addEventListener("change", (e) => { if (e.target.name === "photo") photo = e.target.value || null; });
$("model").addEventListener("change", showPhotos);

$("read").onclick = () => busy($("read"), $("m1"), "Reading the page… about 10 seconds.", async () => {
  showProduct(await post("/api/product", { url: $("url").value.trim() }));
  showRuns([]); loadSaved();
});
$("open").onclick = () => busy($("open"), $("m1"), "Opening…", async () => {
  const o = await post("/api/open", { slug: $("saved").value });
  showProduct(o.product);
  if (o.avatar) { $("avprompt").value = o.avatar.prompt; showAvatar(o.avatar.url); }
  showRuns(o.runs);
});
async function loadSaved() {
  const list = await (await fetch("/api/products")).json();
  $("savedrow").hidden = !list.length;
  $("saved").innerHTML = list.map((p) => '<option value="' + esc(p.slug) + '">' + esc(p.name) + ' · ' + p.runs + (p.runs === 1 ? ' run' : ' runs') + '</option>').join("");
}
loadSaved();
function showRuns(runs) {
  $("sruns").hidden = !runs.length;
  $("runsat").textContent = runs.length ? "Kept in spikes/concept-to-reel/out/products/" + product.slug + "/runs, newest first." : "";
  $("runs").innerHTML = runs.map((r) => '<div class="reel"><div><b>' + esc(r.concept) + '</b> <span class="muted">· ' + esc(r.name.slice(0, 16).replace("_", " at ").replace(/-(\\d\\d)$/, ":$1")) + ' · ' + r.ideas.length + ' ideas, ' + r.scripts.length + ' scripts, ' + r.clips.length + ' clips</span></div>'
    + (r.scripts.length ? '<div class="muted">' + r.scripts.map((x) => esc(x.idea) + ' (' + x.total + ' s, ' + (x.problems.length ? '<span class="bad">' + esc(x.problems.join("; ")) + '</span>' : 'fits the rules') + ')').join("<br>") + '</div>' : '<div class="muted">' + r.ideas.map(esc).join("<br>") + '</div>')
    + (r.clips.length ? '<div class="pics">' + r.clips.map((c) => c.file ? '<video controls src="' + c.file + '" style="width:150px" title="' + esc(c.idea) + '"></video>' : '<span class="' + (c.error ? "bad" : "muted") + '">' + esc(c.error ? "A clip failed: " + c.error : "A clip is still being made.") + '</span>').join("") + '</div>' : "")
    + '</div>').join("");
}
function showProduct(p) {
  product = p; run = null;
  for (const id of ["s3", "s4", "s5"]) $(id).hidden = true;
  $("pname").textContent = product.name;
  const state = (key, value) => product.evidence.find((e) => e.key === key && e.value === value)?.state;
  $("fields").innerHTML = FIELDS.map((f) => {
    if (f.kind === "fixed") return '<label>' + esc(f.name) + '<input type="text" data-fixed="' + f.key + '" value="' + esc(product.fixed[f.key] ?? "") + '"></label>';
    const vals = product.variable[f.key] ?? [];
    const guessed = vals.length && vals.every((v) => state(f.key, v) === "suggested");
    return '<label>' + esc(f.name) + ' <small>' + (vals.length === 0 ? "nothing on the page" : guessed ? "not on the page: these are the model\\'s guesses" : "from the page") + '</small><textarea data-var="' + f.key + '">' + esc(vals.join("\\n")) + '</textarea></label>';
  }).join("");
  $("maysay").value = product.maySay.join("\\n");
  $("pics").innerHTML = product.pictures.length ? product.pictures.map((u, i) => '<label><input type="checkbox" data-pic="' + esc(u) + '"' + ((product.picked ? product.picked.includes(u) : i < 1) ? " checked" : "") + '><img src="' + esc(u) + '" alt=""></label>').join("") : '<span class="muted">No pictures found on the page.</span>';
  showPhotos();
  $("s2").hidden = false; $("s2").scrollIntoView({ behavior: "smooth" });
}

function gather() {
  const lines = (s) => s.split("\\n").map((x) => x.trim()).filter(Boolean);
  for (const el of document.querySelectorAll("[data-fixed]")) product.fixed[el.dataset.fixed] = el.value.trim();
  for (const el of document.querySelectorAll("[data-var]")) product.variable[el.dataset.var] = lines(el.value);
  product.maySay = lines($("maysay").value);
  product.picked = pictures();
  return product;
}
const pictures = () => [...document.querySelectorAll("[data-pic]:checked")].map((el) => el.dataset.pic).filter((u) => u !== person());

async function loadConcepts(pick) {
  concepts = await post("/api/concepts", { product: gather(), mode: $("ideamode").value });
  const row = (c, i) => '<label class="choice' + (c.blocked ? " off" : "") + '"><input type="radio" name="concept" value="' + i + '"' + (c.blocked ? " disabled" : "") + (pick && c.id === pick && !c.blocked ? " checked" : "") + '><span><b>' + esc(c.name) + '</b>' + (c.fromClip ? ' <span class="ok">from a sample clip</span>' : "") + ' · ' + esc(c.onScreen) + ' on screen, ' + esc(c.sound) + ' · ' + c.beats.length + ' shots<br><span class="muted">' + esc(c.idea) + (c.blocked ? ' <span class="bad">Not for this product: ' + esc(c.blocked) + '.</span>' : "") + '</span></span></label>';
  const all = concepts.map((c, i) => [c, i]);
  $("concepts").innerHTML = all.filter((x) => !x[0].blocked).map((x) => row(x[0], x[1])).join("") || '<span class="muted">No concept fits this product yet. Add one below.</span>';
  const off = all.filter((x) => x[0].blocked);
  $("unfitbox").hidden = !off.length; $("unfitsum").textContent = off.length + (off.length === 1 ? " concept is" : " concepts are") + " not for this product";
  $("unfit").innerHTML = off.map((x) => row(x[0], x[1])).join("");
  $("s3").hidden = false;
}
$("toconcepts").onclick = async () => { await loadConcepts(); $("draft").innerHTML = ""; $("s3").scrollIntoView({ behavior: "smooth" }); };
function showDraft(c) {
  $("draft").innerHTML = !c || !c.fromClip ? "" : '<p style="margin:4px 0 4px"><b>' + esc(c.name) + '</b> <span class="muted">· ' + esc(c.idea) + ' · ' + c.beats.length + ' shots over ' + c.lengthSeconds + ' s' + (c.measured ? "" : ' <span class="bad">(the cuts could not be measured; times are the model’s own)</span>') + ' · reels of it run about 20 s, give or take 3, in the same rhythm</span></p>'
    + '<p class="muted" style="margin:0 0 4px"><b>How the camera tells it:</b> ' + esc(c.cameraStory) + '</p><p class="muted" style="margin:0 0 8px"><b>Pace and look:</b> ' + esc(c.feel) + '</p>'
    + '<div style="overflow-x:auto"><table style="min-width:1250px;font-size:13.5px"><thead><tr><th>Beat</th><th>In the clip, and in a 20 s reel</th><th>How it begins</th><th>Camera</th><th>Framing</th><th>Light</th><th>Movement</th><th>Product in frame</th><th>In the sample (replaced)</th><th>Its job</th></tr></thead><tbody>' + c.beats.map((b) => '<tr><td>' + esc(b.label) + '</td><td>' + esc(b.at + " s, " + b.sampleSeconds + " s long; " + b.seconds + " s in a reel") + '</td><td>' + esc(b.transition) + '</td><td>' + esc(b.camera) + '</td><td>' + esc(b.framing) + '</td><td>' + esc(b.light) + '</td><td>' + esc(b.motion) + '</td><td>' + esc(b.product) + '</td><td class="muted">' + esc(b.action) + '</td><td>' + esc(b.job) + '</td></tr>').join("") + '</tbody></table></div>'
;
}
$("concepts").onchange = (e) => showDraft(concepts[e.target.value]);
$("ideamode").onchange = () => { $("seedbox").hidden = $("ideamode").value !== "angle"; if (product) loadConcepts(document.querySelector("[name=concept]:checked") ? concepts[document.querySelector("[name=concept]:checked").value].id : undefined); };
// Add a concept: the reference steps (pull, read, add) in a drawer, run in one go.
let dref = null;
const drawer = (open) => { $("drawer").hidden = !open; $("shade").hidden = !open; };
$("shade").onclick = () => drawer(false); $("dclose").onclick = () => drawer(false);
$("addconcept").onclick = () => { dref = null; $("dpulled").innerHTML = ""; $("dreading").innerHTML = ""; $("dadd").hidden = true; $("dagain").hidden = true; $("dm").textContent = ""; drawer(true); $("dpin").focus(); };
function dShow(r) {
  dref = r; const src = r.source, c = r.reading;
  $("dpulled").innerHTML = '<div class="split" style="grid-template-columns:170px minmax(0,1fr)"><div>' + (r.file ? '<video controls src="' + esc(r.file) + '"></video>' : '<p class="bad">No video could be pulled.</p>') + '</div><div><b>' + esc(src.title || src.file || "Untitled") + '</b><p class="muted">' + [r.sizeMB ? r.sizeMB + " MB" : "", r.measured ? r.measured.lengthSeconds + " s" : "", r.measured ? (r.measured.cuts.length + 1) + " shots" : ""].filter(Boolean).join(" · ") + '</p><p class="muted">' + esc(src.description || "") + '</p></div></div>';
  $("dreading").innerHTML = !c ? "" : '<h2>' + esc(c.name) + '</h2><p class="muted">' + esc(c.idea) + '</p><p class="muted"><b>How the camera tells it:</b> ' + esc(c.cameraStory) + '</p>'
    + '<p class="muted"><b>Pace and look:</b> ' + esc(c.feel) + '</p><p class="muted" style="font-size:13px">Everything below goes into the concept. Only "In the sample" is replaced by your product.</p>'
    + '<div style="overflow-x:auto"><table style="min-width:1250px;font-size:13.5px"><thead><tr><th>Beat</th><th>In the clip</th><th>How it begins</th><th>Camera</th><th>Framing</th><th>Light</th><th>Movement</th><th>Product in frame</th><th>In the sample (replaced)</th><th>Its job</th></tr></thead><tbody>' + c.beats.map((b) => '<tr><td>' + esc(b.label) + '</td><td>' + esc(b.at + " s, " + b.sampleSeconds + " s long") + '</td><td>' + esc(b.transition) + '</td><td>' + esc(b.camera) + '</td><td>' + esc(b.framing) + '</td><td>' + esc(b.light) + '</td><td>' + esc(b.motion) + '</td><td>' + esc(b.product) + '</td><td class="muted">' + esc(b.action) + '</td><td>' + esc(b.job) + '</td></tr>').join("") + '</tbody></table></div>';
  $("dadd").hidden = !c; $("dadd").disabled = false; $("dagain").hidden = !c;
}
async function dRun(get) {
  for (const id of ["dpull", "dupload", "dagain", "dadd"]) $(id).disabled = true;
  $("dm").className = "muted";
  try {
    if (get) { $("dm").textContent = "Getting the clip…"; dShow(await get()); }
    if (!dref || !dref.file) throw new Error("No video could be pulled from that, so there is nothing to read.");
    $("dm").textContent = "Watching the clip… up to a minute.";
    dShow(await post("/api/ref-read", { id: dref.id }));
    $("dm").textContent = "Read. Check the shots, then add it.";
  } catch (e) { $("dm").className = "bad"; $("dm").textContent = e.message; }
  for (const id of ["dpull", "dupload", "dagain", "dadd"]) $(id).disabled = false;
}
$("dpull").onclick = () => dRun(() => post("/api/pin", { url: $("dpin").value.trim() }));
$("dupload").onclick = () => dRun(async () => {
  const f = $("dfile").files[0]; if (!f) throw new Error("Choose a clip first.");
  const r = await fetch("/api/ref-upload?name=" + encodeURIComponent(f.name), { method: "POST", body: f }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
});
$("dagain").onclick = () => dRun(null);
$("dadd").onclick = async () => {
  $("dadd").disabled = true;
  try { const r = await post("/api/ref-add", { id: dref.id }); drawer(false); await loadConcepts(r.addedAs); showDraft(concepts.find((c) => c.id === r.addedAs)); $("s3").scrollIntoView({ behavior: "smooth" }); }
  catch (e) { $("dm").className = "bad"; $("dm").textContent = e.message; $("dadd").disabled = false; }
};

const writeIdeas = (btn) => busy(btn, btn === $("mkideas") ? $("m3") : $("m4"), "Writing ideas…", async () => {
  const picked = document.querySelector("[name=concept]:checked");
  if (!picked) throw new Error("Pick a concept first.");
  concept = concepts[picked.value];
  ({ ideas, run } = await post("/api/ideas", { product: gather(), concept, mode: $("ideamode").value, seeds: $("ideamode").value === "angle" ? $("seed").value.split("\\n").map((x) => x.trim()).filter(Boolean) : [] }));
  $("ideas").innerHTML = ideas.map((x, i) => '<label class="choice"><input type="checkbox" name="idea" value="' + i + '"' + (x.problems.length ? " disabled" : "") + '><span><b>' + esc(x.line) + '</b><br><span class="muted">' + esc(Object.values(x.got).join(" · ")) + '</span>' + (x.problems.length ? '<br><span class="bad">' + esc(x.problems.join("; ")) + '</span>' : "") + (x.angle && x.beats?.length ? (x.seed ? '<br><span class="ok" style="font-size:13px">Seed: ' + esc(x.seed) + '</span>' : "") + '<br><span class="muted" style="font-size:13px">' + esc(x.place) + '</span><table style="margin-top:6px;font-size:13px"><thead><tr><th>Beat</th><th>How it begins (concept)</th><th>Camera (concept)</th><th>Framing</th><th>Action</th><th>Movement</th><th>Product in frame</th><th>Light (concept)</th></tr></thead><tbody>' + x.beats.map((b) => '<tr><td>' + esc(b.label) + '</td><td class="muted">' + esc(b.transition) + '</td><td class="muted">' + esc(b.camera) + '</td><td>' + esc(b.framing) + '</td><td>' + esc(b.action) + '</td><td>' + esc(b.motion) + '</td><td>' + esc(b.product) + '</td><td class="muted">' + esc(b.light) + '</td></tr>').join("") + '</tbody></table>'
      : x.beats?.length ? '<br><span class="muted" style="font-size:13px">' + x.beats.map((b) => '<b>' + esc(b.label) + '</b> ' + esc(b.shot)).join("<br>") + '</span>' : "") + '</span></label>').join("");
  $("s4").hidden = false; $("s4").scrollIntoView({ behavior: "smooth" });
});
$("mkideas").onclick = () => writeIdeas($("mkideas"));
$("moreideas").onclick = () => writeIdeas($("moreideas"));

$("mkscripts").onclick = () => busy($("mkscripts"), $("m4"), "Writing the scripts…", async () => {
  const ticked = [...document.querySelectorAll("[name=idea]:checked")].map((el) => ideas[el.value]);
  if (ticked.length === 0 || ticked.length > 3) throw new Error("Tick one, two or three ideas.");
  const made = await Promise.all(ticked.map((idea) => post("/api/script", { product: gather(), concept, idea, run, provider: $("model").value }).then((s) => ({ idea, ...s }))));
  // Any concept may now show a face where the product is used on one, so the avatar is always offered.
  $("avbox").hidden = false;
  $("avnote").textContent = concept.onScreen === "person" ? "" : "This concept has nobody presenting, but its shots may show a face where the product is used. Make an avatar if you want that face to be the same person in every shot.";
  if (!$("avprompt").value) $("avprompt").value = "A photorealistic vertical portrait of " + (/^[aeiou]/i.test(ticked[0].got.who ?? "") ? "an " : "a ") + (ticked[0].got.who ?? "young woman").replace(/^an? /i, "") + " from India, mid twenties, bare natural skin with no make-up, hair tied back, plain white t-shirt, standing in a softly lit bathroom, looking at the camera with a relaxed expression, waist up, natural phone-camera look.";
  $("reels").innerHTML = "";
  made.forEach((r, n) => {
    const div = document.createElement("div"); div.className = "reel";
    div.innerHTML = '<h2>' + esc(r.idea.line) + '</h2><p class="muted meta">' + esc(r.script.location) + ' · ' + r.total + ' s · ' + r.vo + ' spoken words · <span class="' + (r.problems.length ? "bad" : "ok") + '">' + (r.problems.length ? esc(r.problems.join("; ")) : "fits the rules") + '</span></p>'
      + '<div class="split"><div style="min-width:0">' + (r.idea.angle ? '<div style="overflow-x:auto"><table class="sheet" style="min-width:1380px"><thead><tr><th>Beat</th><th>s</th><th>How it begins</th><th>Camera</th><th>Framing</th><th>Action</th><th>Movement</th><th>Product in frame</th><th>Light</th><th>Sound</th><th>Spoken line</th><th>Said by</th></tr></thead><tbody>' + r.script.shots.map((x, i) => '<tr><td>' + esc(x.label) + '<br><span class="muted" style="font-size:12px">' + esc(x.job) + '</span></td><td><div class="cell" contenteditable="plaintext-only" inputmode="numeric" data-i="' + i + '" data-f="seconds" aria-label="Seconds">' + x.seconds + '</div></td>'
        + ["transition", "camera", "framing", "shot", "motion", "product", "light", "sound", "voiceover"].map((f) => '<td' + (f === "camera" || f === "light" || f === "transition" ? ' class="fixed"' : "") + ' style="min-width:' + (f === "shot" ? 190 : f === "sound" || f === "transition" ? 100 : 130) + 'px"><div class="cell" contenteditable="plaintext-only" data-i="' + i + '" data-f="' + f + '" aria-label="' + f + '">' + esc(x[f]) + '</div></td>').join("")
        + '<td><select data-i="' + i + '" data-f="speaker" aria-label="Said by">' + [["on_screen", "on camera"], ["voiceover", "narrator"], ["none", "nobody"]].map((o) => '<option value="' + o[0] + '"' + (x.speaker === o[0] ? " selected" : "") + '>' + o[1] + '</option>').join("") + '</select></td></tr>').join("") + '</tbody></table></div><p class="muted" style="margin:6px 0 0;font-size:13px">Click a cell to change it. How it begins, camera and light come from the concept (shown lighter); change them only for this script. [product] and [person] become the right picture when the prompt is put together.</p>'
      : '<table><thead><tr><th>Beat</th><th>s</th><th>Shot</th><th>Voiceover</th><th>On-screen text</th></tr></thead><tbody>' + r.script.shots.map((x, i) => '<tr><td>' + esc(x.label) + '</td><td><input type="number" min="1" max="15" step="1" data-i="' + i + '" data-f="seconds" value="' + x.seconds + '" aria-label="Seconds"></td><td style="min-width:240px"><textarea data-i="' + i + '" data-f="shot" aria-label="Shot">' + esc(x.shot) + '</textarea></td><td style="min-width:170px"><textarea data-i="' + i + '" data-f="voiceover" aria-label="Voiceover">' + esc(x.voiceover) + '</textarea></td><td class="muted">' + esc(x.onScreenText) + '</td></tr>').join("") + '</tbody></table>')
      + '<label style="margin-top:10px;font-weight:400">Direction for this clip <small>optional; it outranks the script, for example "she never looks at the camera"</small><input type="text" class="direction"></label>'
      + '<details style="margin-top:10px"><summary class="muted">What the video model is sent</summary><p class="muted" style="margin:8px 0">Written for the chosen video model when you press a button: one line per shot led by its seconds, each picture named with what it is for, spoken words marked. Seedance and Gemini are written differently. You can edit it before making the clip.</p><textarea style="min-height:260px;font:12px/1.5 ui-monospace,Consolas,monospace" placeholder="Not written yet."></textarea></details></div>'
      + '<div style="display:flex;flex-direction:column;gap:8px"><button>Make the clip</button><button class="quiet show">Show the prompt first</button><p class="muted">Not made yet. On-screen text and music are left out of the clip; they are added afterwards.</p><div></div></div></div>';
    const [btn, msg, slot] = [div.querySelector("button"), div.querySelector(".split > div:last-child > p"), div.querySelector(".split > div:last-child > div")];
    // The prompt names each picture by its place, so it is written again whenever the avatar, the
    // ticked pictures or the direction change; an edit made by hand is kept until then.
    const box = div.querySelector("details textarea"), dir = div.querySelector(".direction");
    let wrote = null;
    // The shots, their lengths and the spoken lines can be changed here. The prompt is always
    // written from this table as it stands, so a change is picked up the next time a button is pressed.
    div.querySelector("tbody").addEventListener("input", (e) => {
      const el = e.target, shot = r.script.shots[el.dataset.i];
      if (!shot) return;
      const typed = "value" in el ? el.value : el.textContent;
      shot[el.dataset.f] = el.dataset.f === "seconds" ? Math.max(1, Math.round(Number(typed) || 1)) : typed;
      r.total = r.script.shots.reduce((n, x) => n + x.seconds, 0);
      const said = r.script.shots.reduce((n, x) => n + String(x.voiceover || "").trim().split(" ").filter(Boolean).length, 0);
      div.querySelector(".meta").innerHTML = esc(r.script.location) + ' · ' + r.total + ' s · ' + said + ' spoken words · <span class="ok">changed by you</span>';
      if (wrote) { msg.className = "muted"; msg.textContent = "The script changed. The prompt will be written again from it when you press a button."; }
    });
    const ready = async () => {
      const key = JSON.stringify([person(), pictures(), dir.value, $("model").value, r.script.shots]);
      if (!wrote || wrote.key !== key) {
        const out = await post("/api/prompt", { script: r.script, concept, productName: product.name, avatar: person(), pictures: pictures(), direction: dir.value, idea: r.idea.line, provider: $("model").value });
        wrote = { key, images: out.images, seconds: out.seconds }; box.value = out.prompt;
      }
      return { prompt: box.value, images: wrote.images, seconds: wrote.seconds };
    };
    div.querySelector(".show").onclick = async (e) => {
      e.target.disabled = true; msg.className = "muted"; msg.textContent = "Writing the prompt…";
      try { await ready(); div.querySelector("details").open = true; msg.textContent = "Prompt written. Nothing has been spent."; } catch (err) { msg.className = "bad"; msg.textContent = err.message; }
      e.target.disabled = false;
    };
    btn.onclick = async () => {
      if (!confirm("Start a paid generation on " + $("model").selectedOptions[0].textContent.split(" · ")[0] + " for this script?" + ($("model").value === "omni-long" ? " It is made in two or three steps, and each step is charged." : ""))) return;
      btn.disabled = true; msg.className = "muted"; msg.textContent = "Starting…";
      try {
        msg.textContent = "Writing the prompt…";
        const sent = await ready();
        msg.textContent = "Starting…";
        const { id } = await post("/api/clip", { provider: $("model").value, prompt: sent.prompt, images: sent.images, seconds: sent.seconds, resolution: $("res").value, idea: r.idea.line, run, script: r.script });
        const started = Date.now();
        for (;;) {
          await new Promise((ok) => setTimeout(ok, 6000));
          const s = await post("/api/clip-status", { id });
          const mins = ((Date.now() - started) / 60000).toFixed(1);
          if (s.status === "succeeded") { slot.innerHTML = '<video controls src="' + s.file + '"></video>'; msg.textContent = "Made in " + mins + " min" + (s.tokens ? " · " + s.tokens.toLocaleString() + " tokens billed" : "") + ". Saved on this computer."; loadMade(); break; }
          if (s.status === "failed" || s.status === "cancelled") throw new Error(s.error || "The generation " + s.status + ".");
          msg.textContent = $("model").selectedOptions[0].textContent.split(" · ")[0] + " is making it (" + s.status + ", " + mins + " min)… a clip usually takes a few minutes. Keep this page open.";
        }
      } catch (e) { msg.className = "bad"; msg.textContent = e.message; }
      btn.disabled = false; btn.textContent = "Make it again";
    };
    $("reels").append(div);
  });
  $("s5").hidden = false; $("s5").scrollIntoView({ behavior: "smooth" });
});

async function loadMade() {
  const made = await (await fetch("/api/clips")).json();
  if (made.length) $("made").innerHTML = made.map((m) => '<video controls src="' + m.file + '" style="width:150px"></video>').join("");
}
loadMade();
$("logtoggle").onclick = () => { const shut = $("log").classList.toggle("shut"); $("logtoggle").textContent = shut ? "Show" : "Hide"; };
let logged = "";
setInterval(async () => {
  try {
    const rows = await (await fetch("/api/log")).json();
    const html = rows.map((r) => '<span' + (r.bad ? ' class="bad"' : "") + '>' + esc(r.line) + '</span>').join("\\n");
    if (html === logged) return;
    logged = html; const pre = $("loglines"); pre.innerHTML = html; pre.scrollTop = pre.scrollHeight;
  } catch { /* the server is restarting */ }
}, 1500);
</script></body></html>`;
