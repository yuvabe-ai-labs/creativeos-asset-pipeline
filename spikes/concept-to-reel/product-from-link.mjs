// THROWAWAY SPIKE: a product page link in, the product's answers out.
// Apify reads the page; a model answers the category's questions from it, copying the words
// that support each answer; code then checks those words really are on the page.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { CATEGORY, PRODUCT_TYPES } from "./inputs.mjs";

const ACTOR = "apify~website-content-crawler";

/** The Apify token that works today is in the main repo's .env.staging, so it is read from there first. */
function apifyToken(mainRepo) {
  for (const f of [".env.staging", ".env.local", ".env"]) {
    const p = join(mainRepo, f);
    const m = existsSync(p) && readFileSync(p, "utf8").match(/^APIFY_TOKEN=["']?([^"'\r\n]+)/m);
    if (m) return m[1];
  }
  return process.env.APIFY_TOKEN;
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

/**
 * The product's own pictures in a page's HTML. The page names its main picture (og:image); the
 * gallery sits in the same folder, so every picture from that folder is taken, once each, in its
 * largest size. Resizing parts of an address ("tr:h-750,w-750") are ignored when comparing.
 */
export function productPictures(html) {
  const main = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i)?.[1] ?? html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image/i)?.[1];
  if (!main) return [];
  const parts = (u) => { try { const x = new URL(u.replace(/&amp;/g, "&")); const segs = x.pathname.split("/").filter((s) => s && !/[:,=]/.test(s)); return { folder: x.hostname.replace(/^[a-z]+\d*\./, "") + "/" + segs.slice(0, -1).join("/"), file: segs.at(-1) ?? "", size: Number(u.match(/[hw][-_=](\d{2,4})/)?.[1] ?? 0) }; } catch { return null; } };
  const home = parts(main);
  if (!home) return [];
  const best = new Map();
  for (const m of html.matchAll(/https?:[^"'\s)\\<>]+?\.(?:jpe?g|png|webp)[^"'\s)\\<>]*/gi)) {
    const u = m[0].replace(/&amp;/g, "&");
    const p = parts(u);
    if (!p || p.folder !== home.folder || /f-avif/.test(u)) continue;
    if (!best.has(p.file) || p.size > best.get(p.file).size) best.set(p.file, { u, size: p.size });
  }
  // In the page's own order: a gallery numbers its files (…_1_display, …_2_display).
  const order = (f) => Number(f.match(/_(\d{1,2})_display/)?.[1] ?? 99);
  return [...best.entries()].sort((x, y) => order(x[0]) - order(y[0])).map(([, v]) => v.u);
}

/** A page as a real browser gets it, through Apify, with its scripts left in: a pin keeps its
 *  video addresses in the page's data, which the usual cleaned copy throws away. */
export async function fetchRenderedHtml(url, mainRepo) {
  const res = await fetch(`https://api.apify.com/v2/acts/${ACTOR}/run-sync-get-dataset-items?timeout=240`, {
    method: "POST", headers: { Authorization: `Bearer ${apifyToken(mainRepo)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ startUrls: [{ url }], maxCrawlPages: 1, maxCrawlDepth: 0, crawlerType: "playwright:firefox", saveHtml: true, saveMarkdown: true,
      htmlTransformer: "none", removeElementsCssSelector: "noscript", removeCookieWarnings: true }),
  });
  if (!res.ok) throw new Error(`Apify could not read the page (HTTP ${res.status}): ${(await res.text()).slice(0, 200)}`);
  const [item] = await res.json();
  if (!item) throw new Error("Apify opened the link but brought nothing back. The pin may be private or removed.");
  return { html: item.html ?? "", text: item.markdown ?? item.text ?? "", url: item.url ?? url, meta: item.metadata ?? {} };
}

export async function fetchPage(url, mainRepo) {
  const res = await fetch(`https://api.apify.com/v2/acts/${ACTOR}/run-sync-get-dataset-items?timeout=240`, {
    method: "POST", headers: { Authorization: `Bearer ${apifyToken(mainRepo)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ startUrls: [{ url }], maxCrawlPages: 1, maxCrawlDepth: 0, crawlerType: "playwright:adaptive", saveMarkdown: true, saveHtml: true }),
  });
  if (!res.ok) throw new Error(`Apify could not read the page (HTTP ${res.status}): ${(await res.text()).slice(0, 200)}`);
  const [item] = await res.json();
  if (!item?.markdown && !item?.text) throw new Error("Apify read the page but found no text on it.");
  const markdown = item.markdown ?? item.text;
  // The gallery is not in the page's text, so pictures come from its HTML: Apify's copy and the
  // page as a plain request sees it, whichever shows more of them.
  const raw = await fetch(url, { headers: { "User-Agent": UA } }).then((r) => (r.ok ? r.text() : ""), () => "");
  const found = [item.html ?? "", raw].map(productPictures).sort((x, y) => y.length - x.length)[0];
  const inText = [...new Set([...markdown.matchAll(/!\[[^\]]*\]\((https?:[^)\s]+)\)/g)].map((m) => m[1]))].filter((u) => !/\.svg(\?|$)/i.test(u));
  const pictures = (found.length ? found : inText).slice(0, 16);
  return { url, title: item.metadata?.title ?? "", markdown, pictures };
}

const SYSTEM = `This is the text of one product's page on a shop's website. Fill in the listed details about the product.

- "name": the product's name without the size and without the shop's selling phrases.
- "productType": the nearest one from the list given.
- Put each detail marked "one answer" in "fixed", and each marked "several" in "variable".
- A detail that describes the product or what it does must come from the page. Give "quote": the words from the page that support it, copied exactly, at most 15 words. If the page does not say it, leave the value empty or the list empty. Never guess.
- A "several" detail gets every separate value the page supports, each a phrase of a few words.
- Three details set a scene and promise nothing about the product: who is using it, when and where it is used, and what a short shot can show (the pack, the texture, the product being applied; never a result on the skin). When the page says nothing for one of these, always suggest 3 values that fit this product and the page's audience, each with "suggested": true and an empty quote. "Who" is a kind of person (a student, a new mum), never a skin concern.
- "maySay": every separate thing the page claims the product does or is, each in a short plain line, with its quote. These are the only claims a reel about it may make.
- Ignore offers, prices, delivery, reviews, other products and the shop's menus.`;
const str = { type: "string" };
const SCHEMA = { type: "object", required: ["name", "productType", "fixed", "variable", "maySay"], properties: {
  name: str, productType: str,
  fixed: { type: "array", items: { type: "object", required: ["key", "value", "quote"], properties: { key: str, value: str, quote: str } } },
  variable: { type: "array", items: { type: "object", required: ["key", "values"], properties: { key: str, values: { type: "array", items: { type: "object", required: ["value", "quote", "suggested"], properties: { value: str, quote: str, suggested: { type: "boolean" } } } } } } },
  maySay: { type: "array", items: { type: "object", required: ["claim", "quote"], properties: { claim: str, quote: str } } },
} };

const plain = (s) => s.toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim();

/** `write` is run.mjs's model call. Returns the product in the shape the rest of the spike uses. */
export async function productFromLink(url, mainRepo, write) {
  const page = await fetchPage(url, mainRepo);
  const user = `Category: ${CATEGORY.name}\nProduct types: ${PRODUCT_TYPES.join(", ")}\n\nThe details (key — name (how many answers): what it holds):\n${CATEGORY.fields.filter((f) => f.key !== "product_type").map((f) => `- ${f.key} — ${f.name} (${f.kind === "fixed" ? "one answer" : "several"})${f.hint ? `: ${f.hint}` : ""}`).join("\n")}\n\nThe page:\n${page.markdown.slice(0, 40000)}`;
  const raw = await write(SYSTEM, user, SCHEMA, 0.2);
  const text = plain(page.markdown);
  const onPage = (quote) => Boolean(quote) && text.includes(plain(quote));
  const fixedKeys = CATEGORY.fields.filter((f) => f.kind === "fixed").map((f) => f.key);
  const variableKeys = CATEGORY.fields.filter((f) => f.kind === "variable").map((f) => f.key);

  // Every answer, with where it stands: on the page, suggested, or not found (made up).
  const evidence = [];
  const fixed = { product_type: raw.productType };
  for (const f of raw.fixed) {
    if (!fixedKeys.includes(f.key) || !f.value.trim()) continue;
    const found = onPage(f.quote);
    evidence.push({ key: f.key, value: f.value, quote: f.quote, state: found ? "page" : "not found" });
    if (found) fixed[f.key] = f.value;
  }
  const variable = Object.fromEntries(variableKeys.map((k) => [k, []]));
  for (const v of raw.variable) {
    if (!variableKeys.includes(v.key)) continue;
    for (const x of v.values) {
      if (!x.value.trim()) continue;
      const state = x.suggested ? "suggested" : onPage(x.quote) ? "page" : "not found";
      evidence.push({ key: v.key, value: x.value, quote: x.quote, state });
      if (state !== "not found" && !variable[v.key].includes(x.value)) variable[v.key].push(x.value);
    }
  }
  const maySay = [];
  for (const c of raw.maySay) {
    const found = onPage(c.quote);
    evidence.push({ key: "may_say", value: c.claim, quote: c.quote, state: found ? "page" : "not found" });
    if (found) maySay.push(c.claim);
  }
  return { name: raw.name, url, pageTitle: page.title, pageChars: page.markdown.length, pictures: page.pictures, fixed, variable, maySay, evidence };
}
