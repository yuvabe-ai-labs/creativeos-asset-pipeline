// THROWAWAY SPIKE (not product code, not committed): does concept + product give good ideas,
// and do those ideas give good 20 s scripts? Text only; no video is made here.
//
//   node spikes/concept-to-reel/run.mjs <product page link>   read the product from its page, then ideas, scripts, scores, report
//   node spikes/concept-to-reel/run.mjs                       the same, with the product typed in by hand (inputs.mjs)
//   --no-judge skips the second model
//
// Keys: GOOGLE_GENAI_API_KEY (writer) and OPENAI_API_KEY (judge), from .env.local.
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORY, PRODUCT as TYPED, CONCEPTS, BANNED as TYPED_BANNED } from "./inputs.mjs";
import { productFromLink } from "./product-from-link.mjs";
import { report } from "./report.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
// The repo this folder sits in. Inside a git worktree (.claude/worktrees/<name>) the env files may
// live in the main checkout instead, so that is looked in second. In a normal checkout both are the same.
const REPO = join(HERE, "..", "..");
const MAIN_REPO = /[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/.test(REPO) ? join(REPO, "..", "..", "..") : REPO;
const ENV_DIRS = [...new Set([REPO, MAIN_REPO])];
for (const dir of ENV_DIRS) for (const f of [".env.local", ".env"]) {
  const p = join(dir, f);
  if (existsSync(p)) try { process.loadEnvFile(p); } catch { /* an unreadable env file is skipped */ }
}
const WRITER = process.env.SPIKE_WRITER ?? "gemini-3.8-flash";
const JUDGE = process.env.SPIKE_JUDGE ?? "gpt-5.4-mini";
const NO_JUDGE = process.argv.includes("--no-judge");
const LINK = process.argv.slice(2).find((a) => /^https?:/.test(a));

const fieldName = (key) => CATEGORY.fields.find((f) => f.key === key).name;
const str = { type: "string" };

const { GoogleGenAI } = await import("@google/genai");
const ai = new GoogleGenAI({ apiKey: process.env.GOOGLE_GENAI_API_KEY });
async function write(system, user, schema, temperature) {
  const res = await ai.models.generateContent({
    model: WRITER, contents: [{ role: "user", parts: [{ text: user }] }],
    config: { systemInstruction: system, responseMimeType: "application/json", responseJsonSchema: schema, temperature },
  });
  return JSON.parse(res.text);
}

// ── Stage 0: the product, from its page or typed in ───────────────────────────────────────
const PRODUCT = LINK ? await productFromLink(LINK, MAIN_REPO, write) : TYPED;
const BANNED = LINK ? [] : TYPED_BANNED;
if (LINK) console.log(`Read "${PRODUCT.name}" from the page: ${PRODUCT.evidence.filter((e) => e.state === "page").length} answers on the page, ${PRODUCT.evidence.filter((e) => e.state === "suggested").length} suggested, ${PRODUCT.evidence.filter((e) => e.state === "not found").length} thrown out (not on the page).`);
const maySay = PRODUCT.maySay?.length ? `\n\nWhat the product's page says about it. These are the ONLY things a reel may claim it does or is, in these words or plainer ones; anything else about results is not allowed:\n${PRODUCT.maySay.map((c) => `- ${c}`).join("\n")}` : "";
const fixedLines = Object.entries(PRODUCT.fixed).filter(([, v]) => v).map(([k, v]) => `${fieldName(k)}: ${v}`).join("\n") + maySay;

// ── Stage 1: ideas ────────────────────────────────────────────────────────────────────────
const IDEAS_SYSTEM = `You write idea lines for short product reels. A concept is a fixed format: its beats and kinds of shot never change. An idea is that concept with one value chosen for each variable the concept uses.
Rules:
- Write up to 5 ideas. Never repeat a combination of values; if fewer than 5 different combinations exist, write fewer.
- For each variable the concept uses, choose exactly one value from the product's list, copied word for word. Never invent a value.
- Never mention a variable the concept does not use.
- Choose combinations that differ from each other as much as possible.
- Drop any combination that makes no sense for this product.
- "line" is one plain line, under 16 words, that a marketer would read as a reel idea. It says nothing about the product that the details below do not say, and never uses a word from "Can't claim".`;
const IDEAS_SCHEMA = { type: "object", required: ["ideas"], properties: { ideas: { type: "array", items: { type: "object", required: ["line", "values"],
  properties: { line: str, values: { type: "array", items: { type: "object", required: ["key", "value"], properties: { key: str, value: str } } } } } } } };

const conceptText = (c) => `Concept: ${c.name}. ${c.idea}\nOn screen: ${c.onScreen}. Sound: ${c.sound}.\nBeats, in order:\n${c.beats.map((x, i) => `${i + 1}. ${x.label}: ${x.shot}${x.variables.length ? ` (changes with: ${x.variables.join(", ")})` : " (same in every reel)"}`).join("\n")}`;
const ideasUser = (c) => `${conceptText(c)}\n\nProduct: ${PRODUCT.name}\n${fixedLines}\n\nThe variables this concept uses, with the product's values:\n${c.variables.map((k) => `${k} (${fieldName(k)}): ${PRODUCT.variable[k].join(" | ")}`).join("\n")}`;

const lower = (s) => s.toLowerCase();
const banned = (text) => BANNED.filter((w) => new RegExp(`\\b${w}\\b`, "i").test(text));
function checkIdeas(c, ideas) {
  const combos = c.variables.reduce((n, k) => n * PRODUCT.variable[k].length, 1);
  const unused = Object.keys(PRODUCT.variable).filter((k) => !c.variables.includes(k));
  const seen = new Set();
  const rows = ideas.map((idea) => {
    const got = Object.fromEntries(idea.values.map((v) => [v.key, v.value]));
    const problems = [];
    for (const k of c.variables) {
      if (!(k in got)) problems.push(`no value for ${fieldName(k)}`);
      else if (!PRODUCT.variable[k].includes(got[k])) problems.push(`"${got[k]}" is not one of the product's values for ${fieldName(k)}`);
    }
    for (const k of Object.keys(got)) if (!c.variables.includes(k)) problems.push(`uses ${k}, which the concept does not`);
    for (const k of unused) for (const v of PRODUCT.variable[k]) if (lower(idea.line).includes(lower(v))) problems.push(`the line mentions "${v}" (${fieldName(k)}), which the concept does not use`);
    const b = banned(idea.line); if (b.length) problems.push(`uses a can't-claim word: ${b.join(", ")}`);
    const combo = c.variables.map((k) => got[k]).join(" · ");
    if (seen.has(combo)) problems.push("repeats an earlier combination");
    seen.add(combo);
    return { ...idea, got, problems };
  });
  // How far apart the ideas are: the average share of variables that differ between two ideas.
  let pairs = 0, differ = 0;
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) { pairs++; differ += c.variables.filter((k) => rows[i].got[k] !== rows[j].got[k]).length / c.variables.length; }
  return { rows, combos, spread: pairs ? differ / pairs : null };
}

// ── Stage 2: scripts ──────────────────────────────────────────────────────────────────────
const SCRIPT_SYSTEM = `You write the shot list for one short product reel from a concept, an idea and a product.
Rules:
- One shot per beat, in the concept's order, with the same labels. Never add, drop or reorder a beat.
- The reel runs 20 seconds in total. Each shot runs 2 to 5 seconds, in whole or half seconds.
- One location for the whole reel, named once in "location".
- "shot" says what the camera sees, in one line, following the beat's kind of shot. A beat that changes with a variable shows or says that variable's value from the idea. A beat marked "same in every reel" does not.
- "voiceover": what is said during the shot. When the concept's sound is voice, about 2 words a second and at most 45 words in the whole reel, in plain spoken English. When the sound is music, every voiceover is empty.
- "onScreenText": a few words on screen, or empty.
- Say nothing about the product that its details do not say. Never use a word from "Can't claim". Name where to buy only in the last shot.`;
const SCRIPT_SCHEMA = { type: "object", required: ["location", "shots"], properties: { location: str, shots: { type: "array", items: { type: "object", required: ["label", "seconds", "shot", "voiceover", "onScreenText"],
  properties: { label: str, seconds: { type: "number" }, shot: str, voiceover: str, onScreenText: str } } } } };
const scriptUser = (c, idea) => `${conceptText(c)}\n\nProduct: ${PRODUCT.name}\n${fixedLines}\n\nThe idea: ${idea.line}\n${c.variables.map((k) => `${fieldName(k)}: ${idea.got[k]}`).join("\n")}`;

const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;
function checkScript(c, s) {
  const problems = [];
  const total = s.shots.reduce((n, x) => n + x.seconds, 0);
  if (Math.abs(total - 20) > 1) problems.push(`runs ${total} s, not 20`);
  const want = c.beats.map((x) => x.label).join(" → "), got = s.shots.map((x) => x.label).join(" → ");
  if (want !== got) problems.push(`beats are ${got}; the concept's are ${want}`);
  const vo = s.shots.reduce((n, x) => n + words(x.voiceover), 0);
  if (c.sound === "music" && vo > 0) problems.push(`a music-only concept has ${vo} spoken words`);
  if (c.sound === "voice" && vo > 45) problems.push(`${vo} spoken words; 45 fit in 20 s`);
  for (const x of s.shots) {
    if (x.seconds < 2 || x.seconds > 5) problems.push(`${x.label} runs ${x.seconds} s`);
    if (words(x.voiceover) > x.seconds * 3) problems.push(`${x.label}: ${words(x.voiceover)} words in ${x.seconds} s`);
  }
  const all = s.shots.map((x) => `${x.shot} ${x.voiceover} ${x.onScreenText}`).join(" ");
  const b = banned(all); if (b.length) problems.push(`uses a can't-claim word: ${b.join(", ")}`);
  return { total, vo, problems };
}

// ── A second model reads each script, without knowing how it was made. ───────────────────
const JUDGE_SYSTEM = `You are a senior creative reviewing a 20-second product reel script before it is filmed. Score it honestly; most first drafts are a 3. Return JSON: {"scores": {"idea": n, "filmable": n, "true": n, "ad": n}, "worst": "the single biggest problem, one line", "verdict": "one line"} with each n from 1 to 5.
- idea: does the script actually deliver the stated idea (the person, the moment, the concern, what is shown)?
- filmable: can each shot be shot in its seconds, in the one location, with what is on screen?
- true: does it say only what the product details support, with no forbidden claim?
- ad: would a brand approve this as an ad as written: a hook that earns attention, natural spoken lines, a clear close?`;
async function judge(c, idea, s) {
  const user = `Product details:\n${fixedLines}\n\nFormat: ${c.name} (${c.onScreen} on screen, ${c.sound})\nIdea: ${idea.line}\n\nLocation: ${s.location}\n${s.shots.map((x) => `${x.label} · ${x.seconds}s · ${x.shot}\n   VO: ${x.voiceover || "(none)"}\n   Text: ${x.onScreenText || "(none)"}`).join("\n")}`;
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: JSON.stringify({ model: JUDGE, response_format: { type: "json_object" }, messages: [{ role: "system", content: JUDGE_SYSTEM }, { role: "user", content: user }] }),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
  return JSON.parse((await res.json()).choices[0].message.content);
}

// ── Run ───────────────────────────────────────────────────────────────────────────────────
const offered = CONCEPTS.filter((c) => c.productTypes.length === 0 || c.productTypes.includes(PRODUCT.fixed.product_type));
const hidden = CONCEPTS.filter((c) => !offered.includes(c)).map((c) => c.name);
// A concept cannot make an idea when the product has no value for one of its variables.
const stuck = offered.filter((c) => c.variables.some((k) => !PRODUCT.variable[k]?.length)).map((c) => ({ name: c.name, missing: c.variables.filter((k) => !PRODUCT.variable[k]?.length).map(fieldName) }));
const runnable = offered.filter((c) => !stuck.some((s) => s.name === c.name));
if (stuck.length) console.log(`Cannot run: ${stuck.map((s) => `${s.name} (no ${s.missing.join(", ")})`).join("; ")}`);
console.log(`Offered for a ${PRODUCT.fixed.product_type}: ${offered.map((c) => c.name).join(", ")}. Hidden: ${hidden.join(", ") || "none"}.`);

const results = await Promise.all(runnable.map(async (c) => {
  const raw = await write(IDEAS_SYSTEM, ideasUser(c), IDEAS_SCHEMA, 0.8);
  const ideas = checkIdeas(c, raw.ideas);
  console.log(`${c.name}: ${ideas.rows.length} ideas, ${ideas.rows.filter((r) => r.problems.length).length} with a problem`);
  // A script for up to three ideas, as a person ticking three would get.
  const scripts = await Promise.all(ideas.rows.filter((r) => r.problems.length === 0).slice(0, 3).map(async (idea) => {
    const script = await write(SCRIPT_SYSTEM, scriptUser(c, idea), SCRIPT_SCHEMA, 0.6);
    const check = checkScript(c, script);
    let scored = null;
    if (!NO_JUDGE) try { scored = await judge(c, idea, script); } catch (e) { scored = { error: String(e.message) }; }
    return { idea, script, check, scored };
  }));
  return { concept: c, ideas, scripts };
}));

const OUT = join(HERE, "out", LINK ? "from-link" : "typed");
mkdirSync(OUT, { recursive: true });
const out = { link: LINK ?? null, stuck, at: new Date().toISOString(), writer: WRITER, judge: NO_JUDGE ? null : JUDGE, product: PRODUCT, hidden, prompts: { ideas: IDEAS_SYSTEM, script: SCRIPT_SYSTEM, judge: JUDGE_SYSTEM }, results };
writeFileSync(join(OUT, "results.json"), JSON.stringify(out, null, 2));
writeFileSync(join(OUT, "report.html"), report(out, fieldName));
console.log(`Wrote ${join(OUT, "report.html")}`);
