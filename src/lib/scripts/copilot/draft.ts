import {
  scriptDocSchema, MAX_LOCATIONS, MAX_PRODUCTS,
  type CastMember, type Product, type ScriptDoc, type ScriptLocation, type Shot,
} from "../schema";
import { liveScriptType, type ScriptType } from "../script-types";
import type { DraftOutput, ShotFields } from "./output";
import { fitSpeakingLengths } from "./speaking-length";

// Spec 2 §7 — the model's first draft becomes a valid spec 1 script. The model never writes ids
// (D331); a slightly-off draft is repaired here rather than rejected (Review Focus 3).

const cut = (s: string, n: number) => s.trim().slice(0, n).trim();
const beatKey = (beat: string) => beat.trim().toUpperCase();

/** A shot's length, in tenths of a second, from 0.1 to 60; nonsense becomes 1 second. */
export function clampLength(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.min(60, Math.max(0.1, Math.round(n * 10) / 10));
}

export function castIdFor(name: string, taken: Set<string>): string {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "person";
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  taken.add(id);
  return id;
}

/** A shot id that is not in `taken` (and is then added to it). Random, so an id removed in an
 *  earlier edit is never handed to a new shot (spec 3 keys panels by shot id). */
export function newShotId(taken: Set<string>): string {
  let id: string;
  do id = `s${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
  while (taken.has(id));
  taken.add(id);
  return id;
}

/** The carry rule (D327): a later shot in a beat that repeats the beat's VO line or card leaves it
 *  empty, so the parse does not map the line twice. */
export function carryShot(shots: Shot[], index: number): Shot {
  const shot = shots[index];
  let first = index;
  while (first > 0 && beatKey(shots[first - 1].beat) === beatKey(shot.beat)) first--;
  if (first === index) return shot;
  const head = shots[first];
  return {
    ...shot,
    vo: shot.vo.trim() && shot.vo.trim() === head.vo.trim() ? "" : shot.vo,
    onScreenText: shot.onScreenText.trim() && shot.onScreenText.trim() === head.onScreenText.trim() ? "" : shot.onScreenText,
  };
}

/** D447 — how a shot's product and location references (keys, ids or names) become ids. */
export type AssetResolver = { product: (ref: string) => string | null; location: (ref: string) => string | null };
const NO_ASSETS: AssetResolver = { product: () => null, location: () => null };

/** Keys and names of the doc's own products and locations, for edits that name them. */
export function assetResolverFor(doc: Pick<ScriptDoc, "products" | "locations">): AssetResolver {
  // By id or name; or by the id a name makes ("Bright studio" is bright-studio), which is how an
  // edit names a location it adds in the same reply (D623).
  const slug = (s: string) => castIdFor(s, new Set());
  const find = (list: Array<{ id: string; name: string }>) => (ref: string) => {
    const r = ref.trim().toLowerCase();
    return list.find((x) => x.id === r || x.name.toLowerCase() === r)?.id ?? list.find((x) => x.id === slug(r))?.id ?? null;
  };
  return { product: find(doc.products), location: find(doc.locations) };
}

export function toShot(id: string, f: ShotFields, resolve: (ref: string) => string | null, assets: AssetResolver = NO_ASSETS): Shot {
  const onScreen = [...new Set(f.onScreen.map(resolve).filter((x): x is string => x !== null))];
  // An unknown product or place is dropped, not rejected: a slightly-off draft is repaired (as cast).
  const products = [...new Set(f.products.map(assets.product).filter((x): x is string => x !== null))];
  const location = f.location.trim() ? assets.location(f.location) : null;
  // D642 — whose voice says the line: a cast member, or the narrator; an unknown name is dropped.
  const said = (f.voSpeaker ?? "").trim();
  const voSpeaker = !f.vo.trim() || !said ? null : said.toLowerCase() === "narrator" ? "narrator" : resolve(said);
  return {
    id,
    beat: cut(f.beat, 40),
    lengthSeconds: clampLength(f.lengthSeconds),
    visual: cut(f.visual, 2000),
    vo: cut(f.vo, 1000),
    onScreenText: cut(f.onScreenText, 500),
    onScreen,
    products,
    location,
    ...(voSpeaker ? { voSpeaker } : {}),
  };
}

/** A draft's cast; `manner` is absent from a pasted script's reading, which never writes one. */
type DraftCast = Omit<DraftOutput["cast"][number], "manner"> & { manner?: string };

/** `leadAvatarId`, when the person picked the lead's avatar, is linked on the lead (D362).
 *  `scriptType` (D623): the format's type for a written draft, the paste's for an import. */
export function toScriptDoc(
  draft: Omit<DraftOutput, "suggestions" | "answers" | "cast"> & { cast: DraftCast[] },
  opts: { reelNumber: number | null; avatarIds: ReadonlySet<string>; leadAvatarId?: string | null; scriptType?: ScriptType | null; fitLengths?: boolean },
): ScriptDoc {
  if (draft.cast.length === 0) throw new Error("The draft came back with no cast.");
  if (draft.shots.length === 0) throw new Error("The draft came back with no shots.");

  const taken = new Set<string>();
  const byRef = new Map<string, string>();
  const marked = draft.cast.findIndex((c) => c.isLead);
  const leadIndex = marked >= 0 ? marked : 0;
  const cast: CastMember[] = draft.cast.map((c, i) => {
    const name = cut(c.name, 80) || `Person ${i + 1}`;
    const id = castIdFor(name, taken);
    byRef.set(c.key.trim().toLowerCase(), id);
    byRef.set(name.toLowerCase(), id);
    const manner = cut(c.manner ?? "", 500);
    return {
      id,
      name,
      description: cut(c.description, 2000),
      ...(manner ? { manner } : {}),
      avatarId: i === leadIndex && opts.leadAvatarId ? opts.leadAvatarId : c.avatarId && opts.avatarIds.has(c.avatarId) ? c.avatarId : null,
      isLead: i === leadIndex,
    };
  });
  const resolve = (ref: string) => byRef.get(ref.trim().toLowerCase()) ?? null;

  // D447 — the script's own products and places, by name; the copilot never gives them images.
  const productRefs = new Map<string, string>();
  const productIds = new Set<string>();
  const products: Product[] = (draft.products ?? []).flatMap((p) => {
    const name = cut(p.name, 80);
    if (!name || productIds.size >= MAX_PRODUCTS) return [];
    const id = castIdFor(name, productIds);
    productRefs.set(p.key.trim().toLowerCase(), id).set(name.toLowerCase(), id);
    // D634 — size and look when the model gave them; left out when blank, as on a hand-made product.
    const size = cut(p.size ?? "", 200);
    const looks = cut(p.looks ?? "", 300);
    return [{ id, name, images: [], ...(size ? { size } : {}), ...(looks ? { looks } : {}) }];
  });
  const locationRefs = new Map<string, string>();
  const locationIds = new Set<string>();
  const locations: ScriptLocation[] = (draft.locations ?? []).flatMap((l) => {
    const name = cut(l.name, 80);
    if (!name || locationIds.size >= MAX_LOCATIONS) return [];
    const id = castIdFor(name, locationIds);
    locationRefs.set(l.key.trim().toLowerCase(), id).set(name.toLowerCase(), id);
    return [{ id, name, description: cut(l.description, 2000), image: null }];
  });
  const assets: AssetResolver = {
    product: (ref) => productRefs.get(ref.trim().toLowerCase()) ?? null,
    location: (ref) => locationRefs.get(ref.trim().toLowerCase()) ?? null,
  };
  const raw = draft.shots.map((s, i) => toShot(`s${String(i + 1).padStart(2, "0")}`, s, resolve, assets));

  const h = draft.header;
  const doc = scriptDocSchema.parse({
    header: {
      reelNumber: opts.reelNumber,
      title: cut(h.title, 120) || "Untitled reel",
      format: cut(h.format, 60),
      region: cut(h.region, 60),
      postDate: cut(h.postDate, 80),
      theme: cut(h.theme, 120),
      aspect: cut(h.aspect, 20),
      targetLength: cut(h.targetLength, 40),
      production: cut(h.production, 40),
    },
    context: {
      purpose: cut(draft.context.purpose, 2000),
      settingAndCamera: cut(draft.context.settingAndCamera, 2000),
      disclaimers: cut(draft.context.disclaimers, 2000),
      watchOuts: draft.context.watchOuts.map((w) => cut(w, 1000)).filter(Boolean),
      ...(draft.context.howItsMade?.trim() ? { howItsMade: cut(draft.context.howItsMade, 2000) } : {}),
    },
    cast,
    shots: raw.map((_, i) => carryShot(raw, i)),
    products,
    locations,
    // D643 — none while founder-led is switched off.
    scriptType: liveScriptType(opts.scriptType),
  });
  // D623, D712 — only a Founder-led first draft has its speaking shots raised to fit their words. Any
  // other draft keeps the lengths it was written with, which add up to the target.
  return opts.fitLengths && doc.scriptType === "founder-led" ? fitSpeakingLengths(doc) : doc;
}
