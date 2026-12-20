// THROWAWAY SPIKE: the steps server.mjs runs one at a time, each taking the product as it stands
// on the page (so a person can fix an answer before the next step uses it).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { request as httpsRequest } from "node:https";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORY, CONCEPTS } from "./inputs.mjs";
import { productFromLink } from "./product-from-link.mjs";

export const HERE = dirname(fileURLToPath(import.meta.url));
// The repo this folder sits in. Inside a git worktree (.claude/worktrees/<name>) the env files may
// live in the main checkout instead, so that is looked in second. In a normal checkout both are the same.
export const REPO = join(HERE, "..", "..");
export const MAIN_REPO = /[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/.test(REPO) ? join(REPO, "..", "..", "..") : REPO;
const ENV_DIRS = [...new Set([REPO, MAIN_REPO])];
for (const dir of ENV_DIRS) for (const f of [".env.local", ".env"]) {
  const p = join(dir, f);
  if (existsSync(p)) try { process.loadEnvFile(p); } catch { /* an unreadable env file is skipped */ }
}
// The fal key lives in .env.staging; only that one name is taken from it.
if (!process.env.FAL_KEY) for (const dir of ENV_DIRS) {
  const p = join(dir, ".env.staging");
  const m = existsSync(p) && !process.env.FAL_KEY ? readFileSync(p, "utf8").match(/^FAL_KEY\s*=\s*["']?([^"'\r\n]+)/m) : null;
  if (m) process.env.FAL_KEY = m[1].trim();
}
const WRITER = process.env.SPIKE_WRITER ?? "gemini-3.8-flash";
export const VIDEO_MODEL = process.env.SPIKE_VIDEO_MODEL ?? "dreamina-seedance-2-5-260628"; // the app's own default (seedance.ts)
const ARK = "https://ark.ap-southeast.bytepluses.com/api/v3";

export const fieldName = (key) => CATEGORY.fields.find((f) => f.key === key)?.name ?? key;
const str = { type: "string" };

const { GoogleGenAI } = await import("@google/genai");
const ai = new GoogleGenAI({ apiKey: process.env.GOOGLE_GENAI_API_KEY });
async function write(system, user, schema, temperature, more = []) {
  const res = await ai.models.generateContent({
    model: WRITER, contents: [{ role: "user", parts: [{ text: user }, ...more] }],
    config: { systemInstruction: system, responseMimeType: "application/json", responseJsonSchema: schema, temperature, thinkingConfig: { thinkingLevel: process.env.THINK ?? "low" } },
  });
  return JSON.parse(res.text);
}

export const readProduct = (url) => productFromLink(url, MAIN_REPO, write);

/** The concepts a product can use, and why any other cannot. */
export function conceptsFor(product, fromClips = [], mode = "angle") {
  return [...fromClips, ...CONCEPTS].map((c) => {
    const wrongType = c.productTypes.length > 0 && !c.productTypes.includes(product.fixed.product_type);
    // By angle a concept names no variables, so a missing answer cannot rule it out.
    const missing = mode === "angle" ? [] : c.variables.filter((k) => !product.variable[k]?.length).map(fieldName);
    return { ...c, blocked: wrongType ? `not for a ${product.fixed.product_type}` : missing.length ? `the product has no ${missing.join(", ")}` : "" };
  });
}

const details = (p) => {
  const fixed = Object.entries(p.fixed).filter(([, v]) => v).map(([k, v]) => `${fieldName(k)}: ${v}`).join("\n");
  const may = p.maySay?.length ? `\n\nWhat the product's page says about it. These are the ONLY things a reel may claim it does or is, in these words or plainer ones; anything else about results is not allowed:\n${p.maySay.map((c) => `- ${c}`).join("\n")}` : "";
  return `Product: ${p.name}\n${fixed}${may}`;
};
const changes = (x) => (x.variables.length ? ` (changes with: ${x.variables.join(", ")})` : " (same in every reel)");
/** A concept read from a sample clip carries, for each beat, the camera and how the product is shown. */
const conceptText = (c) => c.fromClip
  ? `Concept: ${c.name}. ${c.idea}\nOn screen: ${c.onScreen}. Sound: ${c.sound}.\nHow the camera tells it: ${c.cameraStory}\nPace and look: ${c.feel}\nBeats, in order. In each, CAMERA, FRAMING, PRODUCT IN FRAME, LIGHT and MOVEMENT are the concept and are kept; ACTION is what the sample happened to show and is restated for the new product:\n${c.beats.map((x, i) => `${i + 1}. ${x.label}, about ${x.seconds} s${changes(x)}\n   JOB IN THE STORY: ${x.job}\n   CAMERA: ${x.camera}\n   FRAMING: ${x.framing}\n   PRODUCT IN FRAME: ${x.product}\n   LIGHT: ${x.light}\n   MOVEMENT IN THE SHOT: ${x.motion}\n   HOW THE SHOT BEGINS: ${x.transition}\n   ACTION IN THE SAMPLE: ${x.action}`).join("\n")}`
  : `Concept: ${c.name}. ${c.idea}\nOn screen: ${c.onScreen}. Sound: ${c.sound}.\nBeats, in order:\n${c.beats.map((x, i) => `${i + 1}. ${x.label}: ${x.shot}${changes(x)}`).join("\n")}`;
/** How long a reel of this concept runs: a sample's own length, within what one generation can make. */
/** The video models a clip can be made with. `seconds` is what a script is timed for and
 *  `maxSeconds` the longest clip one generation can be; `images` is how many pictures it takes. */
export const MODELS = {
  seedance: { name: "Seedance 2.5", seconds: 20, maxSeconds: 23, images: 4 },
  omni: { name: "Gemini Omni 1.2", seconds: 15, maxSeconds: 15, images: 6, parts: [15] },
  // The same model, with the clip then extended: 15 s first, then up to 10 s more per step (Google's
  // limits: an extension adds 3 to 10 s, and the whole may reach 30 s). Each step is a paid generation.
  "omni-long": { name: "Gemini Omni 1.2, extended", seconds: 20, maxSeconds: 25, images: 6, parts: [15, 10, 10] },
  // Alibaba's HappyWan, run on fal (the app's happy-wan.ts): one generation of 2 to 45 s, pictures
  // as references only (fal takes up to 50), billed by the second.
  happywan: { name: "HappyWan", seconds: 20, maxSeconds: 45, images: 6, fal: "alibaba/happy-wan/reference-to-video" },
  "happywan-prime": { name: "HappyWan Prime", seconds: 20, maxSeconds: 45, images: 6, fal: "alibaba/happy-wan/prime/reference-to-video" },
};
const modelOf = (provider) => MODELS[provider] ?? MODELS.seedance;
export const reelSeconds = (provider) => modelOf(provider).seconds;
/** A reel from a sample clip may run a little under or over, to keep the sample's rhythm. */
const SLACK = 3;

const IDEAS_SYSTEM = `You write ideas for short product reels. A concept is a rough storyline: its beats, their order and what each beat is for never change. An idea is that storyline made concrete for ONE product: one value chosen for each variable the concept uses, and every beat restated as what the camera shows for this product.
Rules for the beats of an idea:
- One beat per beat of the concept, same labels, same order. Never add, drop or reorder one.
- The concept's kind of shot tells you the beat's job (show the pack, show it being used, show the result, close on the logo). It was written with one kind of product in mind. Keep the job, and restate the shot as it truly happens with THIS product, going by its product type, what it is and its routine step: how it comes out of its pack, where on the body it goes, whether it needs water, whether it is rinsed off or left on, what is left afterwards. A face wash is lathered on a wet face at a sink and rinsed; a cream is scooped and blended in and left on; a sunscreen is spread before going out.
- Someone watching with the sound off must be able to tell what kind of product this is from the beats alone.
- A chosen value is the idea's focus, not a phrase to repeat. Show it ONCE, in the beat where it naturally happens, in your own words; never paste a value's wording into a beat. The other beats that change with that variable show the other real steps of using this product, in the order they happen, so the reel as a whole runs from the pack, to the product going on where it is used, to what is left afterwards. The focus beat is the one the reel lingers on.
- A product used on the face is shown on a face in at least one beat. Never show it used on the back of a hand unless that is how it is really used.
- The steps of using the product appear in the order they really happen (out of the pack, onto the skin, worked in, rinsed or left, the result). The concept notes which beat usually changes with which variable; that is a suggestion. Put each chosen value in the beat where it truly happens, even if the concept noted another beat, so the order stays true. Every chosen value still appears in exactly one beat.
- A shot is only what a camera sees. Never write what the product does to the skin ("lifting impurities", "reviving dull skin"); show the action and the look.
- A beat marked "same in every reel" still fits the product.
- Keep the concept's "On screen". With "hands", nobody presents or speaks to camera, but the part of the face or body the product is used on may be in the shot when that is where it is used. With "product", no person at all.
- Each beat's shot is one line, one action, something a camera can film in 2 to 5 seconds.
- When a beat gives CAMERA, FRAMING, PRODUCT IN FRAME, LIGHT and MOVEMENT, they are the heart of the concept: the reel is told through that sequence of shots. Write the beat's shot as the new action seen through that same camera. Keep its shot size, angle, lens feel and camera movement; keep the framing (where the subject sits, what is in front and behind); keep how the product sits in the frame (in hand, standing alone, how close, in or out of shot); keep the light and the speed of movement. Change only what happens in front of the lens.
- The sample only ADDED this concept; it does not overrule the rules above. The product's true use always wins over what the sample happened to show: if the sample's product was used on a hand and this product is used on the face, the use beats show the face, shot with the same camera (same size, angle, lens, movement and light), with the framing kept as a composition (where the subject sits, tight or airy) but holding the right subject. A product used on the face is still shown on a face in at least one beat, and the steps of use still run in their true order.
- For these beats the shot may run to two sentences: first the camera and framing ("Low macro, slow push-in, product bottom-left with the face soft behind:"), then the action in that light. Never copy the sample's own product, person or place.
Rules for the whole idea:
- Write up to 5 ideas. Never repeat a combination of values; if fewer than 5 different combinations exist, write fewer.
- For each variable the concept uses, choose exactly one value from the product's list, copied word for word. Never invent a value.
- Never mention a variable the concept does not use.
- Choose combinations that differ from each other as much as possible.
- Drop any combination that makes no sense for this product.
- "line" is one plain line, under 16 words, that a marketer would read as a reel idea. It says nothing about the product that the details below do not say, and never uses a word from "Can't claim".`;
const IDEAS_SCHEMA = { type: "object", required: ["ideas"], properties: { ideas: { type: "array", items: { type: "object", required: ["line", "values", "beats"],
  properties: { line: str, beats: { type: "array", items: { type: "object", required: ["label", "shot"], properties: { label: str, shot: str } } }, values: { type: "array", items: { type: "object", required: ["key", "value"], properties: { key: str, value: str } } } } } } } };

export async function ideasFor(product, c, mode = "angle", seeds = []) {
  if (mode === "angle") return angleIdeas(product, c, seeds);
  const user = `${conceptText(c)}\n\n${details(product)}\n\nThe variables this concept uses, with the product's values:\n${c.variables.map((k) => `${k} (${fieldName(k)}): ${product.variable[k].join(" | ")}`).join("\n")}`;
  const raw = await write(IDEAS_SYSTEM, user, IDEAS_SCHEMA, 0.8);
  const seen = new Set();
  return raw.ideas.map((idea) => {
    const got = Object.fromEntries(idea.values.map((v) => [v.key, v.value]));
    const problems = [];
    for (const k of c.variables) {
      if (!(k in got)) problems.push(`no value for ${fieldName(k)}`);
      else if (!product.variable[k].includes(got[k])) problems.push(`"${got[k]}" is not one of the product's values for ${fieldName(k)}`);
    }
    const combo = c.variables.map((k) => got[k]).join(" · ");
    if (seen.has(combo)) problems.push("repeats an earlier combination");
    seen.add(combo);
    const beats = (idea.beats ?? []).map((x) => ({ label: x.label.split(":")[0].trim(), shot: x.shot }));
    if (beats.map((x) => x.label).join() !== c.beats.map((x) => x.label).join()) problems.push("its beats differ from the concept's");
    return { line: idea.line, got, beats, problems };
  });
}

const scriptSystem = (total, fromClip, max = total + SLACK) => `You write the shot list for one short product reel from a concept, an idea and a product.
Rules:
- One shot per beat, in the concept's order. "label" is the beat's label only (HOOK, INTRO…). Never add, drop or reorder a beat.
- ${fromClip ? `The reel runs about ${total} seconds in total: anywhere from ${total - SLACK} to ${Math.min(total + SLACK, max)}, and never more than ${max}. Each shot runs a whole number of seconds, at least 1, close to the length the concept gives for its beat, so the reel keeps the sample's rhythm: its quick shots stay quick and its long ones stay long.` : `The reel runs ${total} seconds in total. Each shot runs ${total < 20 ? "1 to 4" : "2 to 5"} whole seconds.`}
- When the idea's shot for a beat starts with a camera (shot size, angle, lens feel, movement, framing), keep all of it in the shot line word for word, with how the product sits in the frame and the light. For these beats "shot" may run to two sentences.
- One location for the whole reel, named once in "location".
- "shot" says what the camera sees, in one line. When the idea gives its own beats, follow the idea's shot for that beat: it is the concept's kind of shot already restated for this product, and it outranks the concept's wording. A beat that changes with a variable shows or says that variable's value from the idea. A beat marked "same in every reel" does not.
- "voiceover": what is said during the shot. When the concept's sound is voice, about 2 words a second and at most ${Math.round(total * 2.25)} words in a ${total} s reel, in plain spoken English. When the sound is music, every voiceover is empty.
- "onScreenText": a few words on screen, or empty.
- Say nothing about the product that its details do not say. Never use a word from "Can't claim". Name where to buy only in the last shot, and only if the details give it.`;
const SCRIPT_SCHEMA = { type: "object", required: ["location", "shots"], properties: { location: str, shots: { type: "array", items: { type: "object", required: ["label", "seconds", "shot", "voiceover", "onScreenText"],
  properties: { label: str, seconds: { type: "number" }, shot: str, voiceover: str, onScreenText: str } } } } };
const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;

export async function scriptFor(product, c, idea, provider = "seedance") {
  if (idea.angle) return sheetScript(product, c, idea, provider);
  const user = `${conceptText(c)}\n\n${details(product)}\n\nThe idea: ${idea.line}\n${c.variables.map((k) => `${fieldName(k)}: ${idea.got[k]}`).join("\n")}${idea.beats?.length ? `\n\nThe idea's beats, which the script films:\n${idea.beats.map((x, i) => `${i + 1}. ${x.label}: ${x.shot}`).join("\n")}` : ""}`;
  const want = reelSeconds(provider), max = modelOf(provider).maxSeconds, top = Math.min(want + SLACK, max);
  const script = await write(scriptSystem(want, c.fromClip, max), user, SCRIPT_SCHEMA, 0.6);
  for (const x of script.shots) { x.label = x.label.split(":")[0].trim(); x.seconds = Math.round(x.seconds); }
  const problems = [];
  const total = script.shots.reduce((n, x) => n + x.seconds, 0);
  if (c.fromClip ? total < want - SLACK || total > top : total !== want) problems.push(c.fromClip ? `runs ${total} s, outside ${want - SLACK} to ${top}` : `runs ${total} s, not ${want}`);
  if (script.shots.map((x) => x.label).join() !== c.beats.map((x) => x.label).join()) problems.push("the beats differ from the concept's");
  const vo = script.shots.reduce((n, x) => n + words(x.voiceover), 0);
  const fit = Math.round(total * 2.25);
  if (c.sound === "voice" && vo > fit) problems.push(`${vo} spoken words; ${fit} fit in ${total} s`);
  return { script, total, vo, problems };
}

// ── The shot sheet, and ideas by angle ───────────────────────────────────────────────────────
// One shape from concept to prompt. A sheet row is one shot:
//   from the concept, never changed:  label, job, camera, light, transition, its share of the time
//   written for the product:          framing (the concept's composition, holding the right
//                                     subject), product (how it sits in the frame), action
//   added by the script:              seconds, sound, voiceover, speaker
// An idea is the concept's sheet filmed for one product from one ANGLE: one answer to each of the
// category's angle questions. Nothing is pinned to a beat, and a concept lists no variables.
// In the cells the product is written [product] and the person [person]; the prompt step puts the
// right picture handle there, so no model rewrites a cell on the way to the video model.
const SHEETS = join(HERE, "out", "concept-sheets");
const slugOf = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
const SHEET_SYSTEM = `You are a director of photography. A reel concept is given as beats in order, each with a one-line kind of shot. Write its shot sheet: one row per beat, same labels, same order.
For each row:
- job: what the beat is for in the story, in a few words ("show the product leaving the pack").
- camera: shot size, angle, lens feel, and either a locked frame or one slow simple move.
- framing: the composition: where the subject sits, tight or airy, what is in front and behind. Do not name a kind of product.
- light: the light, in concrete words.
- product: how the product sits in the frame (in hand, standing alone, how close), or "Not in shot".
- motion: what moves in the shot and how fast, in a few words, or "Static.".
One look and one light across the whole reel. Vary the shot size between neighbouring rows so each cut reads as a cut.`;
const SHEET_SCHEMA = { type: "object", required: ["rows"], properties: { rows: { type: "array", items: { type: "object", required: ["label", "job", "camera", "framing", "light", "product", "motion"], properties: { label: str, job: str, camera: str, framing: str, light: str, product: str, motion: str } } } } };

/** A concept's shot sheet. One read from a clip has it; one typed in gets it drafted once and kept. */
export async function sheetOf(c) {
  if (c.fromClip) return c.beats;
  const file = join(SHEETS, `${slugOf(c.name)}.json`);
  if (existsSync(file)) try { const kept = JSON.parse(readFileSync(file, "utf8")); if (kept.length === c.beats.length && kept.every((r) => r.motion)) return kept; } catch { /* drafted again */ }
  const out = await write(SHEET_SYSTEM, `Concept: ${c.name}. ${c.idea}\nOn screen: ${c.onScreen}. Sound: ${c.sound}.\nBeats:\n${c.beats.map((x, i) => `${i + 1}. ${x.label}: ${x.shot}`).join("\n")}`, SHEET_SCHEMA, 0.3);
  if (out.rows.length !== c.beats.length) throw new Error(`The shot sheet for ${c.name} came back with ${out.rows.length} rows for ${c.beats.length} beats. Try again.`);
  const rows = c.beats.map((x, i) => ({ label: x.label, job: out.rows[i].job, camera: out.rows[i].camera, framing: out.rows[i].framing, light: out.rows[i].light, product: out.rows[i].product, motion: out.rows[i].motion ?? "", transition: i ? "Hard cut." : "Opens the reel.", action: x.shot }));
  mkdirSync(SHEETS, { recursive: true });
  writeFileSync(file, JSON.stringify(rows, null, 2));
  return rows;
}

const sheetText = (c, rows) => `Concept: ${c.name}. ${c.idea}\nOn screen: ${c.onScreen}. Sound: ${c.sound}.${c.cameraStory ? `\nHow the camera tells it: ${c.cameraStory}` : ""}${c.feel ? `\nPace and look: ${c.feel}` : ""}\nThe shot sheet, in order:\n${rows.map((x, i) => `${i + 1}. ${x.label}${x.seconds ? `, about ${x.seconds} s` : ""}\n   JOB: ${x.job}\n   CAMERA (kept as it is): ${x.camera}\n   LIGHT (kept as it is): ${x.light}\n   FRAMING, as a composition: ${x.framing}\n   PRODUCT IN FRAME: ${x.product}\n   HOW THE SHOT BEGINS (kept as it is): ${x.transition || "Hard cut."}${x.motion ? `\n   MOVEMENT IN THE ${c.fromClip ? "SAMPLE" : "CONCEPT"} (the kind and speed of movement to keep): ${x.motion}` : ""}\n   ${c.fromClip ? "WHAT THE SAMPLE SHOWED (its own product; only for the kind of moment)" : "KIND OF SHOT"}: ${x.action}`).join("\n")}`;

const ANGLE_SYSTEM = `You write ideas for short product reels.
A concept is a shot sheet: beats in a fixed order, each with its job, its camera and its light. None of that ever changes.
A product is what is true: its details and how it is really used.
An idea is that sheet filmed for ONE product from ONE angle. An angle is one answer to each angle question, chosen from the product's own answers and copied word for word. The angle decides who is seen, where and when the reel happens, and what the spoken lines will later be about. It is never a phrase pasted into a shot, and it is not tied to any one beat.

For every beat of the sheet write four cells:
- framing: the concept's framing kept as a composition (where the subject sits, tight or airy, what is in front and behind), holding the right subject for this product.
- product: how the product sits in the frame in this beat, following the concept's own (in hand, standing alone, how close), or "Not in shot".
- motion: the movement in the shot, in a few words: what moves and how fast (hands, head, the product, a pour), keeping the kind and the speed of movement the concept gives for the beat, restated for this product. "Static." when nothing moves.
- action: what happens in front of the lens for THIS product: one action a camera can film in the beat's few seconds. Going by the product type, what it is and its routine step: how it comes out of its pack, where on the body it goes, whether it needs water, whether it is rinsed off or left on.

Rules for the cells:
- One beat per beat of the sheet, same labels, same order. Never add, drop or reorder one.
- Write the product as [product] and the person as [person], exactly so. Never describe the pack's colour, shape or label, or the person's face, hair or clothes: pictures carry those.
- The beat's job is kept. What the sample or the concept happened to show is restated as it truly happens with this product; never copy a sample's own product, person, place or props.
- Only what a camera sees. Never ad copy ("perfect for busy mums"), never who it is "for" as words in a shot.
- Keep the concept's "On screen". With "hands", nobody presents or speaks to camera, but the part of the face or body the product is used on is in the shot where it is used. With "none", no person at all.
- A beat that is only a logo or a lockup becomes [product] alone, still, on a clean surface.

Rules for the whole idea:
- Write up to 5 ideas, each from a different angle, as different from each other as the product's answers allow. Never repeat an angle. Drop an angle that makes no sense for this product.
- "angle": one answer for each angle question listed, copied word for word from the product's answers. Never invent one.
- "place": the one location the whole reel happens in, fitting the angle's moment of use.
- "line": one plain line, under 16 words, that a marketer would read as a reel idea. It says nothing about the product that its details do not say and never uses a word from "Can't claim".`;
// A seed is the story: one line from a person that says why the reel is worth watching. The
// concept is how it is shot and the angle is who it is for; neither makes it interesting.
const SEED_RULES = (seeds) => `\n\nSEEDS, from the person making the reel. A seed is one line of story: a situation, a tension, a surprise, a small human moment. It is what makes the reel worth watching, and it outranks your own taste for the safe and plain.
${seeds.map((x, i) => `${i + 1}. ${x}`).join("\n")}
- ${seeds.length > 1 ? `Write one idea for each seed, in the order given (${seeds.length} ideas), each from the angle that suits its seed best. Angles may repeat between seeds.` : "Every idea tells this seed, each from a different angle."}
- "seed": the seed the idea is built on, copied word for word.
- The seed lands where there is room for it: the FIRST beat (the hook), the LAST beat (the sign-off), the place the reel happens in, and what the person is doing or dealing with while they use the product. It may bring the props, the place or a second person it needs. Make it plainly visible: someone watching with the sound off should get the story.
- The middle beats still show the product's true use, in order, but inside the seed's situation (one-handed, in a hurry, in the lift mirror), not in a neutral bathroom.
- The camera and the light of every beat stay the concept's. The category's rules still hold.
- "line" tells the seed's story for this product, in a marketer's words.`;
const ANGLE_SCHEMA = { type: "object", required: ["ideas"], properties: { ideas: { type: "array", items: { type: "object", required: ["line", "angle", "place", "beats"], properties: { line: str, place: str, seed: str,
  angle: { type: "array", items: { type: "object", required: ["key", "value"], properties: { key: str, value: str } } },
  beats: { type: "array", items: { type: "object", required: ["label", "framing", "product", "motion", "action"], properties: { label: str, framing: str, product: str, motion: str, action: str } } } } } } } };

async function angleIdeas(product, c, seeds = []) {
  seeds = seeds.map((x) => String(x).trim()).filter(Boolean).slice(0, 5);
  const rows = await sheetOf(c);
  const parts = (CATEGORY.angle ?? []).filter((k) => product.variable[k]?.length);
  const user = `${sheetText(c, rows)}\n\n${details(product)}\nWhat a camera can show of it: ${(product.variable.visible_on_camera ?? []).join(" | ") || "not given"}\n\nRules for every reel in this category (${CATEGORY.name}):\n${(CATEGORY.rules ?? []).map((r) => `- ${r}`).join("\n")}\n\nThe angle questions, with the product's answers:\n${parts.map((k) => `${k} (${fieldName(k)}): ${product.variable[k].join(" | ")}`).join("\n") || "none: write one idea, with an empty angle"}${seeds.length ? SEED_RULES(seeds) : ""}`;
  const raw = await write(ANGLE_SYSTEM, user, ANGLE_SCHEMA, seeds.length ? 0.9 : 0.8);
  const seen = new Set();
  return raw.ideas.map((idea) => {
    const got = Object.fromEntries((idea.angle ?? []).map((v) => [v.key, v.value]));
    const problems = [];
    for (const k of parts) {
      if (!(k in got)) problems.push(`no ${fieldName(k)} in its angle`);
      else if (!product.variable[k].includes(got[k])) problems.push(`"${got[k]}" is not one of the product's answers for ${fieldName(k)}`);
    }
    const combo = parts.map((k) => got[k]).join(" · ");
    if (seen.has(combo) && seeds.length < 2) problems.push("repeats an earlier angle");
    seen.add(combo);
    const same = (idea.beats ?? []).length === rows.length;
    if (!same) problems.push("its beats differ from the concept's");
    // The concept's half of each row is copied in here, never rewritten.
    const beats = same ? rows.map((r, i) => ({ label: r.label, job: r.job, camera: r.camera, light: r.light, transition: r.transition, seconds: r.seconds ?? null, framing: idea.beats[i].framing, product: idea.beats[i].product, motion: idea.beats[i].motion ?? "", action: idea.beats[i].action, shot: idea.beats[i].action })) : [];
    return { line: idea.line, angle: got, got, place: idea.place, seed: seeds.length ? (seeds.find((x) => x === idea.seed) ?? idea.seed ?? seeds[0]) : "", beats, problems };
  });
}

const sheetScriptSystem = (total, fromClip, max) => `You time and voice one short product reel. You are given its shot sheet, already written for the product, the angle it is told from, and the product's details.
Return one row per beat, same labels, same order. Never add, drop or reorder a beat.
- ${fromClip ? `The reel runs about ${total} seconds in total: anywhere from ${total - SLACK} to ${Math.min(total + SLACK, max)}, and never more than ${max}. Each shot runs a whole number of seconds, at least 1, close to the length the sheet gives for its beat, so the quick shots stay quick and the long ones stay long.` : `The reel runs ${total} seconds in total. Each shot runs ${total < 20 ? "1 to 4" : "2 to 5"} whole seconds.`}
- "action": the sheet's action for the beat, kept. Tighten it only so it can happen within the shot's seconds. Keep [product] and [person] written exactly so.
- "sound": the one natural sound the action makes, in a few words ("water running into the sink", "a cap clicking open"), or "quiet room tone" for a still shot. Never music.
- "voiceover": what is said during the shot. When the concept's sound is voice, about 2 words a second and at most ${Math.round(total * 2.25)} words in a ${total} s reel, in plain spoken English, told from the angle (who it speaks to, the concern, the moment). When the sound is music, every voiceover is empty.
- "speaker": "on_screen" when the person in the shot says the line to camera (their face is in the shot), "voiceover" when a narrator says it over the picture, "none" when there is no line.
- Say nothing about the product that its details do not say. Never use a word from "Can't claim". Name where to buy only in the last shot, and only if the details give it.`;
const SHEET_SCRIPT_SCHEMA = { type: "object", required: ["shots"], properties: { shots: { type: "array", items: { type: "object", required: ["label", "seconds", "action", "sound", "voiceover", "speaker"],
  properties: { label: str, seconds: { type: "number" }, action: str, sound: str, voiceover: str, speaker: { type: "string", enum: ["on_screen", "voiceover", "none"] } } } } } };

async function sheetScript(product, c, idea, provider) {
  const want = reelSeconds(provider), max = modelOf(provider).maxSeconds, top = Math.min(want + SLACK, max);
  const angle = Object.entries(idea.angle).map(([k, v]) => `${fieldName(k)}: ${v}`).join("\n");
  const user = `Concept: ${c.name}. On screen: ${c.onScreen}. Sound: ${c.sound}.\n\n${details(product)}\n\nThe idea: ${idea.line}${idea.seed ? `\nThe story it tells (the spoken lines carry this story, in a human voice, not as a list of product facts): ${idea.seed}` : ""}\nPlace: ${idea.place}\nThe angle:\n${angle || "none"}\n\nThe shot sheet:\n${idea.beats.map((x, i) => `${i + 1}. ${x.label}${x.seconds ? `, about ${x.seconds} s` : ""}\n   JOB: ${x.job}\n   CAMERA: ${x.camera}\n   FRAMING: ${x.framing}\n   PRODUCT IN FRAME: ${x.product}\n   MOVEMENT: ${x.motion}\n   ACTION: ${x.action}`).join("\n")}`;
  const out = await write(sheetScriptSystem(want, c.fromClip, max), user, SHEET_SCRIPT_SCHEMA, 0.6);
  const problems = [];
  if (out.shots.length !== idea.beats.length) problems.push("the beats differ from the concept's");
  // Every column of the sheet is kept on the shot; the concept's and the idea's cells are copied, not rewritten.
  const shots = idea.beats.map((b, i) => { const x = out.shots[i] ?? {}; return { label: b.label, seconds: Math.max(1, Math.round(x.seconds ?? b.seconds ?? 3)), transition: b.transition || "Hard cut.", camera: b.camera, framing: b.framing, product: b.product, shot: x.action ?? b.action, motion: b.motion ?? "", light: b.light, sound: x.sound ?? "quiet room tone", voiceover: c.sound === "music" ? "" : x.voiceover ?? "", speaker: c.sound === "music" ? "none" : x.speaker ?? "none", onScreenText: "", job: b.job }; });
  const script = { location: idea.place, shots };
  const total = shots.reduce((n, x) => n + x.seconds, 0);
  if (c.fromClip ? total < want - SLACK || total > top : total !== want) problems.push(c.fromClip ? `runs ${total} s, outside ${want - SLACK} to ${top}` : `runs ${total} s, not ${want}`);
  const vo = shots.reduce((n, x) => n + words(x.voiceover), 0);
  const fit = Math.round(total * 2.25);
  if (c.sound === "voice" && vo > fit) problems.push(`${vo} spoken words; ${fit} fit in ${total} s`);
  return { script, total, vo, problems };
}

// ── A concept read from one sample clip ──────────────────────────────────────────────────────
// The same reading the admin does in slice 1 (src/prompts/template-concept-draft.ts, measured with
// ffmpeg as in src/lib/media/ffmpeg.ts, cleaned as in src/lib/templates/draft/clean.ts), retyped
// here because the spike is plain scripts. One difference, on purpose: the sample is a SEED, not
// something to copy. What is taken from it is the storytelling through the camera: for every
// shot its size, angle, lens feel and movement, and how the product sits in the frame.
const BEAT_LABELS = ["HOOK", "INTRO", "STORY", "STEP", "BODY", "PAYOFF", "OUTRO"];
const CUT_SCENE_SCORE = 0.25, CUT_IGNORE_BEFORE_SECONDS = 0.3;
const oneDecimal = (n) => Math.round(n * 10) / 10;

/** The clip's length and the seconds where the picture cuts, from one ffmpeg run. */
export async function measureVideo(bytes, ext) {
  const ffmpeg = createRequire(join(REPO, "package.json"))("ffmpeg-static");
  const dir = mkdtempSync(join(tmpdir(), "spike-clip-"));
  try {
    const input = join(dir, `in.${ext}`);
    writeFileSync(input, bytes);
    const stderr = await new Promise((ok, no) => {
      const proc = spawn(ffmpeg, ["-hide_banner", "-i", input, "-vf", `select='gt(scene,${CUT_SCENE_SCORE})',showinfo`, "-an", "-f", "null", "-"], { stdio: ["ignore", "ignore", "pipe"] });
      let out = ""; proc.stderr.on("data", (d) => { out += d.toString(); });
      proc.on("error", (e) => no(new Error(`ffmpeg could not start: ${e.message}`))); proc.on("close", () => ok(out));
    });
    const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
    if (!m) throw new Error("ffmpeg could not open the clip");
    const cuts = [...stderr.matchAll(/pts_time:(\d+(?:\.\d+)?)/g)].map((c) => oneDecimal(Number(c[1]))).filter((s) => s > CUT_IGNORE_BEFORE_SECONDS);
    return { lengthSeconds: oneDecimal(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])), cuts: [...new Set(cuts)].sort((a, b) => a - b) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const CLIP_SYSTEM = `You are watching one short product reel as a director of photography would, to take from it the way it tells its story with the camera, so that a reel for a DIFFERENT product can be filmed the same way. The reel is a seed, not something to copy: its product, its person, its place and its words do not matter. Its sequence of shots does.

What to return:
- name: a short name for the format, two to four words. Never the sample's brand or product.
- idea: one line saying what the reel does, for any product.
Be as detailed and exact as you can in every field. Detail is the point: someone who never saw the reel should be able to shoot the same sequence from your words alone. But stay in context: describe only what is in this reel, and never pad with generic praise.
- cameraStory: three to five sentences on how the camera tells the story across the whole reel: where it starts, how it moves closer or further from shot to shot, when and how the product is first revealed, how the shots hand over to each other, how it ends.
- feel: two or three sentences on pace and look: how fast it cuts and whether the rhythm speeds up or slows, the light (soft or hard, warm or cool, where it comes from), the colour mood, the kind of place, handheld or steady.
- lengthSeconds: the reel's length. When the user message gives a measured length, use it.
- beats: the reel's shots, in order.
  - label: from this list only: ${BEAT_LABELS.join(", ")}. A label may repeat.
  - startSeconds: 0 or one of the cut times the user message lists. Every cut starts a new shot. Give one beat per shot, unless two neighbouring shots clearly do the same job with the same camera. Never invent a beat where there is no cut. At most 10 beats.
  - job: what this shot does in the story, in a few words that fit any product ("shows the problem", "the product arrives", "the product in use", "the result", "the sign-off").
  - camera: the heart of it. Shot size (extreme macro, macro, close-up, medium, wide), angle and height (eye level, top-down, low, over the shoulder), lens feel (shallow focus with a soft background, wide and deep, any focus pull and what it pulls from and to), and camera movement with its speed (locked, slow push-in, quick pan left, tilt up, handheld follow). Be exact and concrete.
  - framing: the composition. Where the subject sits in the frame (centred, left third, bottom half), what is in the foreground and what is behind, how much empty space, and whether the frame is tight or airy.
  - light: the light in this shot: soft or hard, its direction, warm or cool, any highlight or reflection that matters (a gloss on a cream, a rim of light on the pack).
  - motion: what moves in front of the camera and how fast (a slow scoop, a quick splash, a still pack, a hand entering from the right).
  - transition: how this shot begins after the one before: a hard cut, a cut on the movement, a match of shape or position, a dissolve. For the first shot, how the reel opens.
  - product: how the product sits in this shot: not in shot, held to the lens, in hand while used, standing alone on a surface, how much of the frame it fills, lit how. Say "the product", never its name or colour.
  - action: what happens in front of the camera in this sample, in a few plain words. This is the part a new product will replace.
  - variables: the listed keys this shot shows or says.
- variables: what this reel turns on. Use only the keys listed in the user message, each with the value this video shows, in a few words.
- notCovered: if the reel turns on something none of the listed keys covers (a price, an offer, a season), name it here. Do not invent a key.
- onScreen: "person" when a person presents or their whole face carries the reel; "hands" when only hands, arms or a part of the face are seen; "none" when no part of a person appears.
- sound: "voice" when someone speaks or narrates; "music" otherwise.`;
const CLIP_SCHEMA = { type: "object", required: ["name", "idea", "cameraStory", "feel", "lengthSeconds", "onScreen", "sound", "beats", "variables", "notCovered"], properties: {
  name: str, idea: str, cameraStory: str, feel: str, lengthSeconds: { type: "number" }, onScreen: { type: "string", enum: ["person", "hands", "none"] }, sound: { type: "string", enum: ["voice", "music"] },
  beats: { type: "array", items: { type: "object", required: ["label", "startSeconds", "job", "camera", "framing", "light", "motion", "transition", "product", "action", "variables"], properties: { framing: str, light: str, motion: str, transition: str, label: { type: "string", enum: BEAT_LABELS }, startSeconds: { type: "number" }, job: str, camera: str, product: str, action: str, variables: { type: "array", items: str } } } },
  variables: { type: "array", items: { type: "object", required: ["key", "example"], properties: { key: str, example: str } } }, notCovered: { type: "array", items: str } } };

/** One sample clip in, one concept out, in the shape every later step already takes. */
export async function conceptFromClip(bytes, mimeType, ext) {
  let measured = null;
  try { measured = await measureVideo(bytes, ext); } catch { /* the model's own times are used, and the page says so */ }
  const allowed = CATEGORY.fields.filter((f) => f.kind === "variable");
  const user = [`Category: ${CATEGORY.name}`, "", "The variables you may use (key — name: what it holds):", ...allowed.map((f) => `- ${f.key} — ${f.name}: ${f.hint ?? ""}`),
    ...(measured ? ["", `Measured length: ${Math.round(measured.lengthSeconds)} s.`, measured.cuts.length ? `The picture cuts at these seconds: ${measured.cuts.join(", ")}. So the reel has ${measured.cuts.length + 1} shots.` : "The picture never cuts: the reel is one continuous shot."] : [])].join("\n");
  // Uploaded first, not sent inside the request: encoded inline, a clip over about 14 MB is refused.
  let file = await ai.files.upload({ file: new Blob([bytes], { type: mimeType }), config: { mimeType } });
  for (let i = 0; file.state === "PROCESSING" && i < 60; i++) { await new Promise((ok) => setTimeout(ok, 2000)); file = await ai.files.get({ name: file.name }); }
  if (file.state !== "ACTIVE") throw new Error("Gemini could not open the clip.");
  let raw;
  try { raw = await write(CLIP_SYSTEM, user, CLIP_SCHEMA, 0.2, [{ fileData: { fileUri: file.uri, mimeType } }]); }
  finally { ai.files.delete({ name: file.name }).catch(() => {}); }

  const keys = new Set(allowed.map((f) => f.key));
  const variables = [...new Set(raw.variables.filter((v) => keys.has(v.key)).map((v) => v.key))];
  const examples = Object.fromEntries(raw.variables.filter((v) => keys.has(v.key)).map((v) => [v.key, v.example]));
  const length = measured ? measured.lengthSeconds : raw.lengthSeconds;
  const starts = measured ? [0, ...measured.cuts] : null;
  let beats = raw.beats.map((b) => ({ ...b, at: starts ? starts.reduce((best, s) => (Math.abs(s - b.startSeconds) < Math.abs(best - b.startSeconds) ? s : best), 0) : Math.max(0, oneDecimal(b.startSeconds)) }));
  const seen = new Set();
  beats = beats.sort((a, b) => a.at - b.at).filter((b) => !seen.has(b.at) && seen.add(b.at)).slice(0, 10);
  // The sample's own seconds are kept (sampleSeconds); "seconds" is that rhythm scaled to a 20 s reel.
  const total = reelSeconds();
  beats = beats.map((b, i) => ({
    label: b.label, job: b.job.trim(), camera: b.camera.trim(), framing: b.framing.trim(), light: b.light.trim(), motion: b.motion.trim(), transition: b.transition.trim(), product: b.product.trim(), action: b.action.trim(),
    sampleSeconds: oneDecimal((beats[i + 1]?.at ?? length) - b.at),
    shot: `${b.camera.trim()}: ${b.action.trim()}`, at: b.at,
    seconds: Math.max(1, Math.round((((beats[i + 1]?.at ?? length) - b.at) * total) / length)),
    variables: [...new Set(b.variables.filter((k) => variables.includes(k)))],
  }));
  return { fromClip: true, name: raw.name.trim(), idea: raw.idea.trim(), cameraStory: raw.cameraStory.trim(), feel: raw.feel.trim(), lengthSeconds: oneDecimal(length), onScreen: raw.onScreen, sound: raw.sound,
    productTypes: [], variables, examples, beats, notCovered: raw.notCovered.filter(Boolean), measured: measured ? { lengthSeconds: measured.lengthSeconds, shots: measured.cuts.length + 1 } : null };
}

// ── The clip's prompt, written the way Seedance 2.5 asks for it ──────────────────────────────
// Rules taken from the app's own Seedance guides (src/prompts/video-prompt-seedance.ts and
// multishot-prompt-generate.ts, which cite BytePlus's Seedance 2.5 prompt guide):
//   - each shot on its own line, led by its seconds in whole numbers: "0-3s: …"
//   - within a shot: subject, action, scene, visual style, camera, sound, in that order
//   - a picture is called "@Image 1" (counted from 1), with what it is for and what it is not for
//   - a product or a referenced person is named and pinned to its picture, never described
//   - one focused action a shot; a steady frame or one slow simple move; shot sizes vary at cuts
//   - () marks music, <> a sound effect, {} spoken words, with the language said before the words
//   - no captions, logos or on-screen text: graphics are added in the edit
// A model rewrites each shot to these rules; code then adds the seconds, the picture lines and
// the spoken words, so the writer can never get those wrong.
const BEATS_SYSTEM = `You rewrite the shots of one short vertical product reel so a video model (Seedance 2.5) can film them in a single generation. You are given the shots in order, the pictures attached to the request and what each is, and sometimes a direction from the person making the reel.

Return exactly one beat per shot, in the same order. Never merge, split, add or drop a shot.

EACH BEAT
- Keep the shot's subject, setting and action. Add no people, props, places, weather or time of day that the shot does not give.
- Write it in this order: subject, action, scene, visual style, camera, sound. Leave out any part the shot does not need.
- One focused action. If the shot chains several, keep them in order as one continuous take.
- When a shot gives its camera in square brackets, that camera comes from the reference clip and is the point of the reel: use exactly that shot size, angle, lens feel, camera movement and light, instead of choosing your own. What is in the frame, and where, comes from the shot's own text, never from the brackets. Such a beat may run to two sentences so none of it is lost. The camera rule below is only for shots without one.
- Camera: name the shot size (macro, close-up, medium, wide) and either a steady locked frame or one slow simple move ("a slow push-in"). Vary the shot size between neighbouring beats so each cut reads as a cut. Never handheld unless asked. Say only what the camera does, never what the subject seems to become.
- Say what things rest on where they could float ("the jar on the counter", "feet on the floor").
- Hands: say what each hand holds and what the step leaves.

THE PICTURES
- The product: call it by the handle and short name you are given, written exactly ("the jar exactly as in @Image 2"). Never describe its colour, shape, label, lettering or logo; the picture carries that.
- The person, when a picture of them is attached: call them by the handle you are given ("the woman from @Image 1"). Never describe their skin, hair, build or clothes. With no picture of them, name them in the shot's own words.
- Never mention a picture that is not in the list.

LEAVE OUT
- All on-screen text: captions, subtitles, claim cards, price tags, badges, web addresses and logos. They are added in the edit. A shot that is only a logo or a lockup becomes the product alone, still, centred on a clean surface, with nothing written.
- Any result on the skin that the shot text does not show.
- The spoken words. They are added after you. For each beat only say who speaks: "on_screen" when the person in the shot says the line to camera, "voiceover" when a narrator says it over the picture, "none" when the shot has no line.
- In a beat where the person speaks on screen: their face is visible, nothing covers the mouth, no fast head turns.
- Sound: close every beat with the one natural sound its action makes, marked <> ("<water running into the sink>", "<a cap clicking open>", "<gel squeezing from a tube>", "<quiet room tone>" for a still shot). Never ask for music, a song, a beat or a soundtrack in any form: music is added in the edit, and a clip whose music resembles a real track is refused.
- These words: "cinematic masterpiece", "ultra realistic", "8K", "stunning", "beautiful".

THE DIRECTION, when given, outranks everything above except the one-beat-per-shot rule: write it into every beat it touches.`;
const BEATS_SCHEMA = { type: "object", required: ["beats"], properties: { beats: { type: "array", items: { type: "object", required: ["text", "speaker"], properties: { text: str, speaker: { type: "string", enum: ["on_screen", "voiceover", "none"] } } } } } };

/** `assets` is every picture sent, in order: { kind: "person" | "product" }. */
// The same shots are written out differently for each video model. What differs:
//                    Seedance 2.5                         Gemini Omni 1.2
//   a picture        "@Image 2"                            "the second attached image" (its docs: say in
//                                                           plain words how each picture is used; the
//                                                           old <IMAGE_REF_n> tags are deprecated)
//   a shot's time    "0-3s: …"                             "[0-3s] …" (its documented timecode form)
//   a sound          <water running>                       "Sound: water running."
//   a spoken line    {words}, language said before         "…: "words"", as the app's Omni prompts do
//   closing lines    none                                  no music, no on-screen text, pictures are
//                                                           references and not opening frames
//   longest clip     about 20 s                            15 s (longer shots are scaled down to fit)
const ORDINAL = ["first", "second", "third", "fourth", "fifth", "sixth"];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Whole seconds per shot, scaled down in proportion when the script runs longer than the model can make. */
function fitSeconds(seconds, max) {
  const sum = seconds.reduce((n, s) => n + s, 0);
  if (sum <= max) return seconds;
  const out = seconds.map((s) => Math.max(1, Math.floor((s * max) / sum)));
  for (let i = 0, left = max - out.reduce((n, s) => n + s, 0); left > 0; i = (i + 1) % out.length, left--) out[i] += 1;
  return out;
}

/** Returns { prompt, seconds }: the text for the chosen model and the clip length it describes. */
export async function seedancePrompt({ script, concept, productName, assets, direction, provider = "seedance" }) {
  const omni = String(provider).startsWith("omni");
  // HappyWan, by Alibaba's Wan prompt guide: pictures are "Image 1", "Image 2" (no @); shots are
  // "Shot 1 [0–3 s] …" after an overall description; a line written as X says: "…" is kept word
  // for word, and a clip with none gets lines invented unless told "No dialogue."
  const wan = String(provider).startsWith("happywan");
  const plain = omni || wan;
  const handle = (i) => (wan ? `Image ${i + 1}` : omni ? `the ${ORDINAL[i] ?? `${i + 1}th`} attached image` : `@Image ${i + 1}`);
  const person = assets.findIndex((a) => a.kind === "person");
  const products = assets.map((a, i) => (a.kind === "product" ? i : -1)).filter((i) => i >= 0);
  const short = productName.split(/\s+/).slice(0, 4).join(" ");
  const list = [
    person >= 0 ? `${handle(person)}: the person on screen. Call them "the person from ${handle(person)}".` : concept.onScreen === "person" ? "No picture of the person is attached: name them in the shot's own words." : "",
    products.length ? `${products.map(handle).join(", ")}: the product (${short}). Call it "the ${short} exactly as in ${handle(products[0])}".` : "No picture of the product is attached: name it plainly.",
  ].filter(Boolean).join("\n");
  const user = `Format: ${concept.name}. ${concept.onScreen === "person" ? "A person is on screen." : concept.onScreen === "hands" ? "Nobody presents or speaks to camera. Hands do the work, and a face is in the shot only where the product is used on the face; then show it plainly, without hiding it." : "No person appears."} Sound: ${concept.sound}.\nPlace: ${script.location}\n\nThe pictures attached:\n${list}${wan ? "\nThis video model names pictures by their order: Image 1, Image 2. Never write @Image. It has no opening frame, so each beat says where it happens." : ""}${omni ? "\nThis video model has no picture tags. Never write @Image. Refer to a picture only by the words given above (\"the second attached image\")." : ""}\n\n${direction?.trim() ? `Direction from the person making the reel: ${direction.trim()}\n\n` : ""}The shots:\n${script.shots.map((x, i) => `${i + 1}. (${x.seconds} s) ${x.shot}${concept.fromClip && concept.beats[i] ? ` [camera, from the reference: ${concept.beats[i].camera} Light: ${concept.beats[i].light}]` : ""}${x.voiceover ? ` [a line is spoken here]` : ""}`).join("\n")}`;
  const sheet = script.shots.length > 0 && script.shots.every((x) => typeof x.camera === "string");
  let beats;
  if (sheet) {
    // Each shot is put together from its own columns, in the order the video models read best:
    // how it begins, camera, framing, action, movement, product in frame, light, sound. Only [product] and [person] change.
    const it = products.length ? `the ${short} exactly as in ${handle(products[0])}` : `the ${short}`;
    const who = person >= 0 ? `the person from ${handle(person)}` : "the person";
    // Within one shot the picture is named once; after that the short name is enough.
    const row = () => { let p = 0, w = 0; return (t) => { const v = String(t ?? "").trim().replace(/\[product\]/gi, () => (p++ ? `the ${short}` : it)).replace(/\[person\]/gi, () => (w++ ? "the person" : who)); return v ? cap(/[.!?]$/.test(v) ? v : `${v}.`) : ""; }; };
    beats = script.shots.map((x) => { const cell = row(); return {
      text: [cell(x.transition), cell(x.camera), cell(x.framing), cell(x.shot), x.motion && !/^static\.?$/i.test(x.motion.trim()) ? `Movement: ${cell(x.motion)}` : "", x.product && !/^not in shot/i.test(x.product.trim()) ? `Product in frame: ${cell(x.product)}` : "", x.light ? `Light: ${cell(x.light)}` : "", `<${String(x.sound || "quiet room tone").replace(/[<>]/g, "").replace(/\.$/, "")}>`].filter(Boolean).join(" "),
      speaker: concept.sound === "music" || !String(x.voiceover ?? "").trim() ? "none" : x.speaker && x.speaker !== "none" ? x.speaker : "voiceover",
    }; });
  } else {
    beats = (await write(BEATS_SYSTEM, user, BEATS_SCHEMA, 0.3)).beats;
    // A miscount would shift every shot's seconds, so the script's own shot text is used instead.
    if (beats.length !== script.shots.length) beats = script.shots.map((x) => ({ text: x.shot, speaker: x.voiceover ? "voiceover" : "none" }));
  }

  const head = [
    person >= 0 ? `${cap(handle(person))} is the person on screen: their face, hair and clothes in every shot they are in, not the pose or the background of that picture.` : "",
    products.length ? `${cap(products.map(handle).join(" and "))} ${products.length > 1 ? "are" : "is"} the product: its pack, label and colours exactly as pictured, not its position, the background or any words printed around it in the picture.` : "",
    `One place throughout: ${script.location}. Vertical 9:16.${concept.onScreen === "hands" ? " Nobody presents or speaks to camera; a face is seen only in the shots where the product is used on it." : concept.onScreen === "none" ? " No person appears." : " The same one person in every shot."} No captions, subtitles, logos or on-screen text.`,
    sheet && direction?.trim() ? `Direction for the whole reel, which outranks the shots below: ${direction.trim()}` : "",
    // Music is never asked for: Seedance refuses a clip whose own music resembles a real track, so it is added in the edit.
    plain ? "" : concept.sound === "music" ? "Sound: only the natural sounds of each action. No music, no soundtrack. Nobody speaks." : "Sound: the voice and the natural sounds of each action. No music, no soundtrack. The same one voice speaks every line.",
  ].filter(Boolean).join("\n");
  const secs = fitSeconds(script.shots.map((x) => x.seconds), modelOf(provider).maxSeconds);
  const spoken = concept.sound !== "music" && script.shots.some((x) => x.voiceover);
  let at = 0;
  const lines = script.shots.map((x, i) => {
    const from = at; at += secs[i];
    const b = beats[i], line = String(x.voiceover ?? "").trim();
    if (plain) {
      // Omni and HappyWan have no marks: a sound is said in plain words and a spoken line sits in quotes.
      const text = b.text.trim().replace(/[,.;]?\s*<([^<>]+)>\.?/g, (_, s) => `. Sound: ${s.trim().replace(/\.$/, "")}.`).replace(/\s*\(([^()]*music[^()]*)\)/gi, "");
      const said = !line || concept.sound === "music" ? "" : wan ? (b.speaker === "on_screen"
        ? ` The person says to camera, in Indian English, in a calm natural tone at a moderate speed: "${line.replace(/"/g, "'")}"`
        : ` A narrator says off-screen, in Indian English, in a calm natural tone at a moderate speed: "${line.replace(/"/g, "'")}"`) : b.speaker === "on_screen"
        ? ` The person says on camera, in Indian English, calm and natural: "${line.replace(/"/g, "'")}"`
        : ` Voiceover, off-screen, in Indian English, calm and natural: "${line.replace(/"/g, "'")}"`;
      return { text: `${text.replace(/@Image ?(\d+)/g, "Image $1")}${said}`, secs: secs[i] };
    }
    const said = !line || concept.sound === "music" ? "" : b.speaker === "on_screen"
      ? ` In Indian English, calm and natural, the person says to camera: {${line}}`
      : ` In Indian English, calm and natural, a narrator says over the picture: {${line}}`;
    return `${from}-${at}s: ${b.text.trim()}${said}`;
  });
  if (wan) {
    // Alibaba's multi-shot formula: overall description, then shot number + timestamp + content.
    // Its own example opens each later shot with "Hard cut transition".
    let t = 0;
    const ladder = lines.map((l, i) => { const from = t; t += l.secs; return `Shot ${i + 1} [${from}–${t} s] ${i && !/^hard cut/i.test(l.text) ? "Hard cut transition. " : ""}${l.text}`; }).join("\n");
    const close = [
      spoken ? "Only the lines given are spoken, in exactly their words, by the same one voice. Nobody else speaks. No background music."
        : "No dialogue. No background music.",
      "No on-screen text.",
      assets.length ? "The images are references for the person and the product, not opening frames." : "",
    ].filter(Boolean).join("\n");
    return { prompt: `${head}\n\n${ladder}\n\n${close}`, seconds: at };
  }
  if (!omni) return { prompt: `${head}\n\n${lines.join("\n")}`, seconds: at };
  // Omni always makes a sound track and reads well-rendered text into a scene unasked, so both are
  // steered in closing lines, in the words the app's own Omni prompts use (compose-omni-prompt.ts).
  const tail = [
    spoken ? "Sound design: ambience, foley and only the lines given, in exactly their words. Nobody else speaks. Speaking starts within the first second and every line is finished before the clip ends; no line is cut off. No background music."
      : "Sound design: ambience and foley only. Nobody speaks: no dialogue, no voiceover, no narration, no singing. No background music.",
    "No on-screen text.",
    assets.length ? "Use the attached images as references for the video. They should not be used as literal opening frames." : "",
  ].filter(Boolean).join("\n\n");
  // One part per generation. Each part's seconds start again at 0, as Google's page asks of an
  // extension ("0s refers to the beginning of the extended part").
  const groups = splitParts(lines.map((l) => l.secs), modelOf(provider).parts ?? [15]);
  const ladder = (g) => { let t = 0; return g.map((i) => { const from = t; t += lines[i].secs; return `[${from}-${t}s] ${lines[i].text}`; }).join("\n"); };
  const sound = tail.split("\n\n").slice(0, 2).join("\n\n");
  const texts = groups.map((g, k) => (k === 0 ? `${head}\n\n${ladder(g)}\n\n${tail}`
    : `Extend this video. The scene continues in the same place, with the same people and the same product, in the same light and look${spoken ? ", and the same voice" : ""}. The timings below start again at 0 for this new part.\n\n${ladder(g)}\n\n${sound}`));
  const prompt = texts.map((t, k) => (k === 0 ? t : `${partMark(k + 1, groups[k].reduce((n, i) => n + lines[i].secs, 0))}\n\n${t}`)).join("\n\n");
  return { prompt, seconds: at, parts: groups.length };
}
/** The line that separates the parts of a prompt sent in several steps. Kept in the text a person
 *  can edit, so what is sent is always what they saw. */
const partMark = (n, secs) => `=== PART ${n}: sent as an extension of the clip so far (${secs} s more) ===`;
const PART_LINE = /^=== PART \d+[^\n]*===[ \t]*$/m;
/** Which shots go in which generation: as many as fit the first, then each extension, none under 3 s. */
function splitParts(secs, caps) {
  const parts = [[]];
  let sum = 0;
  secs.forEach((s, i) => {
    const cap = caps[Math.min(parts.length - 1, caps.length - 1)];
    if (parts.at(-1).length && sum + s > cap && parts.length < caps.length) { parts.push([]); sum = 0; }
    parts.at(-1).push(i); sum += s;
  });
  const len = (p) => p.reduce((n, i) => n + secs[i], 0);
  for (let k = parts.length - 1; k > 0; k--) while (len(parts[k]) < 3 && parts[k - 1].length > 1) parts[k].unshift(parts[k - 1].pop());
  return parts;
}

// ── Gemini Omni: one request that returns the finished clip ──────────────────────────────────
// The request shape is the one the app already uses and checked against the live API
// (src/lib/video-gen/providers/gemini-omni.ts), re-read against Google's page on 2026-12-17:
// pictures first and the text last, duration as a string ("15s", 3 to 15), store:true because the
// clip is delivered as a link, background:false so the answer is the finished clip.
export const OMNI_MODEL = process.env.SPIKE_OMNI_MODEL ?? "gemini-omni-1.2-flash";
const GAPI = "https://generativelanguage.googleapis.com/v1beta";
/** A POST that may take minutes to answer: Node's own fetch gives up after five. */
function postLong(url, headers, body) {
  return new Promise((ok, no) => {
    const req = httpsRequest(url, { method: "POST", headers: { ...headers, "Content-Length": Buffer.byteLength(body) } }, (res) => {
      const chunks = []; res.on("data", (c) => chunks.push(c)); res.on("end", () => ok({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", no);
    req.setTimeout(560000, () => req.destroy(new Error("Gemini did not answer within 9 minutes. The clip may still have been made and billed: check the Google account before trying again.")));
    req.end(body);
  });
}
const ffmpegRun = (args) => new Promise((ok) => {
  const bin = createRequire(join(REPO, "package.json"))("ffmpeg-static");
  const proc = spawn(bin, ["-hide_banner", "-v", "error", ...args], { stdio: ["ignore", "ignore", "pipe"] });
  let err = ""; proc.stderr.on("data", (d) => { err += d.toString(); });
  proc.on("error", (e) => ok({ code: -1, err: e.message })); proc.on("close", (code) => ok({ code, err }));
});
/** Two clips end to end, as one file. */
export async function joinClips(first, second) {
  const dir = mkdtempSync(join(tmpdir(), "spike-join-"));
  try {
    const [a, b, out] = ["a.mp4", "b.mp4", "out.mp4"].map((f) => join(dir, f));
    writeFileSync(a, first); writeFileSync(b, second);
    const r = await ffmpegRun(["-y", "-i", a, "-i", b, "-filter_complex", "[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[v][a]", "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "18", "-c:a", "aac", out]);
    if (r.code !== 0 || !existsSync(out)) throw new Error(`the two parts could not be joined: ${r.err.trim().slice(-200)}`);
    return readFileSync(out);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/**
 * One clip from Gemini. A prompt in several parts (see partMark) is made in steps: the first part
 * as a new clip, each later part as an extension of the one before, named by its interaction id.
 * Google's page does not say whether an extension's answer is the whole clip or only the new
 * seconds, so the answer is measured: if it is as long as everything so far it is kept as the
 * whole; if it is only the new part, the two are joined here.
 * On a failure after the first step, the error carries `partial`: what was made and paid for.
 */
export async function makeOmniClip({ prompt, images, seconds, resolution }, onStep = () => {}) {
  const key = process.env.GOOGLE_GENAI_API_KEY;
  if (!key) throw new Error("GOOGLE_GENAI_API_KEY is not set.");
  const texts = prompt.split(PART_LINE).map((t) => t.trim()).filter(Boolean);
  const lengthOf = (t, fallback) => { const ends = [...t.matchAll(/^\[\d+-(\d+)s\]/gm)].map((m) => Number(m[1])); return ends.length ? Math.max(...ends) : fallback; };
  const parts = await Promise.all(images.slice(0, MODELS.omni.images).map(async (url, i) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Picture ${i + 1} could not be fetched (${r.status}). Nothing was charged.`);
    const type = (r.headers.get("content-type") ?? "").split(";")[0].trim();
    return { type: "image", data: Buffer.from(await r.arrayBuffer()).toString("base64"), mime_type: /^image\//.test(type) ? type : "image/jpeg" };
  }));
  const format = (duration) => ({ type: "video", resolution: ["360p", "720p", "1080p", "4k"].includes(resolution) ? resolution : "720p", aspect_ratio: "9:16", delivery: "uri", duration: `${duration}s` });
  const refused = (m) => (/content_blocked|usage policy|recognizable|photorealistic children/i.test(m) ? `Gemini refused this request: ${m}` : m);
  const ask = async (body) => {
    const res = await postLong(`${GAPI}/interactions`, { "x-goog-api-key": key, "Content-Type": "application/json" }, JSON.stringify({ model: OMNI_MODEL, ...body, store: true, background: false, stream: false }));
    let it = {}; try { it = JSON.parse(res.text); } catch { /* not JSON: the text is the message */ }
    return { status: res.status, it, message: it.error?.message ?? (res.status >= 300 ? `Gemini answered ${res.status}: ${res.text.slice(0, 300)}` : "") };
  };
  const videoOf = async (it) => {
    if (it.status === "failed") throw new Error(refused(it.error?.message ?? "Gemini could not make the clip."));
    const uri = (it.steps ?? []).filter((x) => x.type === "model_output").flatMap((x) => x.content ?? []).find((c) => c.type === "video" && c.uri)?.uri;
    if (!uri) throw new Error("Gemini finished but returned no video.");
    // The clip's file is not ready the moment its link arrives.
    const name = uri.match(/files\/([a-zA-Z0-9_-]+)/)?.[0];
    for (let i = 0; name && i < 60; i++) {
      const f = await fetch(`${GAPI}/${name}`, { headers: { "x-goog-api-key": key } }).then((r) => (r.ok ? r.json() : null), () => null);
      if (!f || f.state === "ACTIVE") break;
      if (f.state === "FAILED") throw new Error("Gemini made the clip but could not prepare its file.");
      await new Promise((done) => setTimeout(done, 5000));
    }
    const video = await fetch(uri, { headers: { "x-goog-api-key": key } });
    if (!video.ok) throw new Error(`The finished clip could not be downloaded (${video.status}). Its link: ${uri}`);
    return Buffer.from(await video.arrayBuffer());
  };

  // Step 1: a new clip.
  const first = Math.min(15, Math.max(3, Math.round(lengthOf(texts[0], seconds))));
  onStep(texts.length > 1 ? `step 1 of ${texts.length}: a new ${first} s clip` : `a new ${first} s clip`);
  const one = await ask({ input: [...parts, { type: "text", text: texts[0] }], generation_config: { video_config: { task: parts.length ? "reference_to_video" : "text_to_video" } }, response_format: format(first) });
  if (one.status >= 300) throw new Error(refused(one.message));
  let bytes = await videoOf(one.it), total = first, tokens = one.it.usage?.total_tokens ?? 0, last = one.it.id;

  // Later steps: each extends the clip so far.
  for (let k = 1; k < texts.length; k++) {
    try {
      if (!last) throw new Error("Gemini gave the first step no id, so it cannot be extended.");
      const more = Math.min(10, Math.max(3, Math.round(lengthOf(texts[k], 5))));
      onStep(`step ${k + 1} of ${texts.length}: extending by ${more} s`);
      // Learned from the first real run (2026-12-17): "previous_interaction_id is not allowed when
      // video task is set", so no task is sent; the text alone, naming the earlier step, extends it,
      // and Gemini answers with the whole clip. The form with the pictures sent again stays as a
      // fallback only.
      const forms = [{ input: texts[k] }, { input: [...parts, { type: "text", text: texts[k] }] }];
      let got = null;
      for (const [n, form] of forms.entries()) {
        got = await ask({ ...form, previous_interaction_id: last, response_format: format(more) });
        if (got.status < 400 || got.status >= 500 || /content_blocked|usage policy/i.test(got.message)) break;
        onStep(`step ${k + 1}: form ${n + 1} of the extension request was not accepted (${got.message.slice(0, 160)})${n < forms.length - 1 ? "; trying a plainer one" : ""}`);
      }
      if (got.status >= 300) throw new Error(refused(got.message));
      const ext = await videoOf(got.it);
      tokens += got.it.usage?.total_tokens ?? 0; last = got.it.id ?? last;
      const extLength = await measureVideo(ext, "mp4").then((m) => m.lengthSeconds, () => null);
      if (extLength !== null && extLength >= total + more - 1.5) { bytes = ext; onStep(`step ${k + 1}: Gemini returned the whole clip (${extLength} s)`); }
      else { bytes = await joinClips(bytes, ext); onStep(`step ${k + 1}: Gemini returned ${extLength ?? "an unmeasured number of"} s; joined to the ${total} s before it`); }
      total += more;
    } catch (e) {
      const err = new Error(`Step ${k + 1} of ${texts.length} failed: ${e instanceof Error ? e.message : e}. The first ${total} s were made and billed, and are kept.`);
      err.partial = { bytes, tokens, seconds: total };
      throw err;
    }
  }
  return { bytes, tokens: tokens || null, interaction: last ?? null, seconds: total, steps: texts.length };
}

// The face Seedance accepts: one made by Seedream 5.0 on this same account, passed on untouched
// (its own link, no re-saving). Any other picture of a person is refused.
export const AVATAR_MODEL = process.env.SPIKE_AVATAR_MODEL ?? "seedream-5-0-260128";
export async function makeAvatar(prompt) {
  const res = await fetch(`${ARK}/images/generations`, { method: "POST", headers: auth(),
    body: JSON.stringify({ model: AVATAR_MODEL, prompt, size: "1600x2848", response_format: "url", watermark: false, sequential_image_generation: "disabled" }) });
  const text = await res.text();
  let json = {}; try { json = JSON.parse(text); } catch { /* not JSON: the text is the message */ }
  const url = json.data?.[0]?.url;
  if (!res.ok || !url) throw new Error(json.error?.message ?? json.data?.[0]?.error?.message ?? `Seedream refused the request (${res.status}): ${text.slice(0, 300)}`);
  return { url };
}

const auth = () => ({ Authorization: `Bearer ${process.env.BYTEPLUS_API_KEY}`, "Content-Type": "application/json" });

// HappyWan on fal's queue (the app's fal/client.ts): submit once, then ask its status_url and
// read its response_url, both used exactly as fal returns them. fal bills once the job is taken.
const FAL_JOBS = join(HERE, "out", "fal-jobs");
const falAuth = () => { if (!process.env.FAL_KEY) throw new Error("FAL_KEY is not set (it is read from .env.local, .env or .env.staging)."); return { Authorization: `Key ${process.env.FAL_KEY}`, "Content-Type": "application/json" }; };
async function startFalClip({ prompt, images, seconds, resolution, provider }) {
  const m = modelOf(provider);
  const body = { prompt: prompt.replace(/@Image ?(\d+)/g, "Image $1"), duration: Math.min(45, Math.max(2, Math.round(seconds))),
    resolution: ["480p", "720p", "1080p"].includes(resolution) ? resolution : "720p", aspect_ratio: "9:16", audio: true };
  if (images.length) body.reference_image_urls = images.slice(0, m.images);
  const res = await fetch(`https://queue.fal.run/${m.fal}`, { method: "POST", headers: falAuth(), body: JSON.stringify(body) });
  const text = await res.text();
  let json = {}; try { json = JSON.parse(text); } catch { /* not JSON: the text is the message */ }
  if (!res.ok || !json.request_id) throw new Error(`fal refused the ${m.name} request (${res.status}): ${text.slice(0, 400)}`);
  const id = `fal-${json.request_id}`;
  mkdirSync(FAL_JOBS, { recursive: true });
  writeFileSync(join(FAL_JOBS, `${id}.json`), JSON.stringify({ statusUrl: json.status_url, responseUrl: json.response_url, endpoint: m.fal }, null, 2));
  return id;
}
async function falClipStatus(id) {
  let job; try { job = JSON.parse(readFileSync(join(FAL_JOBS, `${id}.json`), "utf8")); } catch { return { status: "failed", videoUrl: null, tokens: null, error: "This clip's fal addresses were not kept, so it cannot be asked about." }; }
  const res = await fetch(job.statusUrl, { headers: falAuth() });
  if (!res.ok) throw new Error(`Could not ask fal about the clip (${res.status}).`);
  const st = (await res.json()).status;
  if (st !== "COMPLETED") return { status: st === "IN_QUEUE" ? "queued" : "running", videoUrl: null, tokens: null, error: null };
  const out = await fetch(job.responseUrl, { headers: falAuth() });
  const text = await out.text();
  let json = {}; try { json = JSON.parse(text); } catch { /* not JSON */ }
  if (!out.ok || !json.video?.url) return { status: "failed", videoUrl: null, tokens: null, error: `fal: ${(typeof json.detail === "string" ? json.detail : json.detail?.[0]?.msg) ?? text.slice(0, 400)}` };
  return { status: "succeeded", videoUrl: json.video.url, tokens: null, error: null, seconds: json.duration ?? null };
}

/** Starts one paid generation (Seedance, or HappyWan on fal) and returns its task id. */
export async function startClip({ prompt, images, seconds, resolution, provider }) {
  if (modelOf(provider).fal) return startFalClip({ prompt, images, seconds, resolution, provider });
  const content = [{ type: "text", text: prompt }, ...images.slice(0, 4).map((url) => ({ type: "image_url", image_url: { url }, role: "reference_image" }))];
  const res = await fetch(`${ARK}/contents/generations/tasks`, { method: "POST", headers: auth(),
    body: JSON.stringify({ model: VIDEO_MODEL, content, resolution, ratio: "9:16", duration: Math.min(30, Math.max(4, Math.round(seconds))) }) });
  const text = await res.text();
  let json = {}; try { json = JSON.parse(text); } catch { /* not JSON: the text is the message */ }
  if (!res.ok || !json.id) {
    const message = json.error?.message ?? `Seedance refused the request (${res.status}): ${text.slice(0, 300)}`;
    // content[0] is the text, so content[N] is the Nth picture sent.
    const faces = [...message.matchAll(/content\[(\d+)\]/g)].map((m) => Number(m[1])).filter((n) => n > 0);
    if (/real person/i.test(message) && faces.length) throw new Error(`Picture${faces.length > 1 ? "s" : ""} ${faces.join(" and ")} of the ones sent show${faces.length > 1 ? "" : "s"} a real person, which Seedance refuses. Untick ${faces.length > 1 ? "them" : "it"} and try again. (Counted in the order shown; an avatar you made counts as picture 1.) Nothing was charged.`);
    throw new Error(message);
  }
  return json.id;
}

export async function clipStatus(id) {
  if (String(id).startsWith("fal-")) return falClipStatus(id);
  const res = await fetch(`${ARK}/contents/generations/tasks/${id}`, { headers: auth() });
  if (!res.ok) throw new Error(`Could not ask Seedance about the clip (${res.status}).`);
  const t = await res.json();
  return { status: t.status, videoUrl: t.content?.video_url ?? null, tokens: t.usage?.completion_tokens ?? null, error: t.error?.message ?? null };
}
