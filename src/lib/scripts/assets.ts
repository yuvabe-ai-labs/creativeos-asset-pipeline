import { z } from "zod";
import {
  scriptImageSchema,
  scriptDocSchema,
  MAX_LOCATION_VERSIONS,
  MAX_LOCATIONS,
  MAX_PRODUCT_IMAGES,
  MAX_PRODUCTS,
  type LocationVersion,
  type ScriptDoc,
  type ScriptImage,
  type ScriptLocation,
} from "./schema";
import { castIdFor } from "./copilot/draft";

// D446 — every change to a script's own products and locations, and to which of them each shot
// uses, in one pure place. The copilot's ops, the script page's pickers and the image routes all
// call this, so a product removed by chat and one removed by a click leave the doc the same way:
// gone from the list AND from every shot that showed it.

export type AssetOp =
  | { op: "add_product"; name: string }
  | { op: "rename_product"; productId: string; name: string }
  /** D634 — the product's real size and how its contents look; an omitted field is left as it is. */
  | { op: "set_product_details"; productId: string; size?: string; looks?: string }
  | { op: "remove_product"; productId: string }
  | { op: "set_product_images"; productId: string; images: ScriptImage[] }
  | { op: "add_location"; name: string; description: string }
  | { op: "update_location"; locationId: string; name: string; description: string }
  | { op: "remove_location"; locationId: string }
  | { op: "set_location_image"; locationId: string; image: ScriptImage | null; mode?: "fresh" | "change"; note?: string }
  | { op: "set_shot_assets"; shotId: string; products: string[]; location: string | null };

/** The same ops as a request body (the script page posts one at a time). */
export const assetOpSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("add_product"), name: z.string() }),
  z.object({ op: z.literal("rename_product"), productId: z.string(), name: z.string() }),
  z.object({ op: z.literal("set_product_details"), productId: z.string(), size: z.string().max(200).optional(), looks: z.string().max(300).optional() }),
  z.object({ op: z.literal("remove_product"), productId: z.string() }),
  z.object({ op: z.literal("set_product_images"), productId: z.string(), images: z.array(scriptImageSchema) }),
  z.object({ op: z.literal("add_location"), name: z.string(), description: z.string() }),
  z.object({ op: z.literal("update_location"), locationId: z.string(), name: z.string(), description: z.string() }),
  z.object({ op: z.literal("remove_location"), locationId: z.string() }),
  z.object({
    op: z.literal("set_location_image"), locationId: z.string(), image: scriptImageSchema.nullable(),
    mode: z.enum(["fresh", "change"]).optional(), note: z.string().optional(),
  }),
  z.object({ op: z.literal("set_shot_assets"), shotId: z.string(), products: z.array(z.string()), location: z.string().nullable() }),
]) satisfies z.ZodType<AssetOp>;

/** Every image URL an op would put in the doc. */
export function opImageUrls(op: AssetOp): string[] {
  if (op.op === "set_product_images") return op.images.map((i) => i.url);
  if (op.op === "set_location_image" && op.image) return [op.image.url];
  return [];
}

/** Every image URL the doc already holds. */
export function docImageUrls(doc: ScriptDoc): Set<string> {
  return new Set([
    ...doc.products.flatMap((p) => p.images.map((i) => i.url)),
    ...doc.locations.flatMap((l) => (l.image ? [l.image.url] : [])),
    // D489 — a past plate stays usable: restoring it is never refused as a foreign picture.
    ...doc.locations.flatMap((l) => (l.versions ?? []).map((v) => v.url)),
  ]);
}

/** D489 — a location's plates for the version switcher: its versions, or, for a location stored
 *  before versions existed, its current plate as the only one. */
export function locationVersions(location: ScriptLocation): LocationVersion[] {
  if (location.versions?.length) return location.versions;
  return location.image ? [location.image] : [];
}

/** D489 — the doc without its locations' past plates: for what reads the script, not its history
 *  (the copilot's prompt, the share diff, the canvas freeze). */
export function withoutLocationVersions(doc: ScriptDoc): ScriptDoc {
  return { ...doc, locations: (doc.locations ?? []).map((l) => ({ ...l, versions: undefined })) };
}

/** D489 — the versions after `image` becomes the plate: a picture the location never held is added
 *  last (the oldest dropped past the cap); one it held already, as on a restore, adds nothing. A
 *  location from before versions starts from its current plate, so that one is not lost. */
function nextVersions(
  location: ScriptLocation,
  image: ScriptImage | null,
  how: { mode?: "fresh" | "change"; note?: string },
): LocationVersion[] {
  const versions = locationVersions(location);
  if (!image || versions.some((v) => v.url === image.url)) return versions;
  const note = how.note?.trim().slice(0, 500);
  const added: LocationVersion = { ...image, ...(how.mode ? { mode: how.mode } : {}), ...(note ? { note } : {}) };
  return [...versions, added].slice(-MAX_LOCATION_VERSIONS);
}

export type AssetOpResult =
  | { ok: true; doc: ScriptDoc; touchedShotIds: string[] }
  | { ok: false; error: string };

const cut = (s: string, n: number) => s.trim().slice(0, n).trim();

/** An id from a name, unique among `taken` (the same slug rule as cast ids, D331). */
export function assetIdFor(name: string, taken: Set<string>): string {
  return castIdFor(name, taken);
}

class AssetError extends Error {}

function apply(doc: ScriptDoc, op: AssetOp, touched: Set<string>): ScriptDoc {
  const productOf = (id: string) => {
    if (!doc.products.some((p) => p.id === id)) throw new AssetError(`There is no product "${id}".`);
  };
  const locationOf = (id: string) => {
    if (!doc.locations.some((l) => l.id === id)) throw new AssetError(`There is no location "${id}".`);
  };
  const named = (name: string) => {
    const n = cut(name, 80);
    if (!n) throw new AssetError("It needs a name.");
    return n;
  };

  switch (op.op) {
    case "add_product": {
      if (doc.products.length >= MAX_PRODUCTS) throw new AssetError(`A script can have up to ${MAX_PRODUCTS} products.`);
      const name = named(op.name);
      const id = assetIdFor(name, new Set(doc.products.map((p) => p.id)));
      return { ...doc, products: [...doc.products, { id, name, images: [] }] };
    }
    case "rename_product": {
      productOf(op.productId);
      const name = named(op.name);
      return { ...doc, products: doc.products.map((p) => (p.id === op.productId ? { ...p, name } : p)) };
    }
    case "set_product_details": {
      productOf(op.productId);
      const details = {
        ...(op.size !== undefined ? { size: op.size.trim() } : {}),
        ...(op.looks !== undefined ? { looks: op.looks.trim() } : {}),
      };
      return { ...doc, products: doc.products.map((p) => (p.id === op.productId ? { ...p, ...details } : p)) };
    }
    case "remove_product": {
      productOf(op.productId);
      const shots = doc.shots.map((s) => {
        if (!s.products.includes(op.productId)) return s;
        touched.add(s.id);
        return { ...s, products: s.products.filter((id) => id !== op.productId) };
      });
      return { ...doc, products: doc.products.filter((p) => p.id !== op.productId), shots };
    }
    case "set_product_images": {
      productOf(op.productId);
      const seen = new Set<string>();
      const images = op.images.filter((i) => !seen.has(i.url) && !!seen.add(i.url)).slice(0, MAX_PRODUCT_IMAGES);
      return { ...doc, products: doc.products.map((p) => (p.id === op.productId ? { ...p, images } : p)) };
    }
    case "add_location": {
      if (doc.locations.length >= MAX_LOCATIONS) throw new AssetError(`A script can have up to ${MAX_LOCATIONS} locations.`);
      const name = named(op.name);
      const id = assetIdFor(name, new Set(doc.locations.map((l) => l.id)));
      return { ...doc, locations: [...doc.locations, { id, name, description: cut(op.description, 2000), image: null }] };
    }
    case "update_location": {
      locationOf(op.locationId);
      const name = named(op.name);
      const description = cut(op.description, 2000);
      return { ...doc, locations: doc.locations.map((l) => (l.id === op.locationId ? { ...l, name, description } : l)) };
    }
    case "remove_location": {
      locationOf(op.locationId);
      const shots = doc.shots.map((s) => {
        if (s.location !== op.locationId) return s;
        touched.add(s.id);
        return { ...s, location: null };
      });
      return { ...doc, locations: doc.locations.filter((l) => l.id !== op.locationId), shots };
    }
    case "set_location_image": {
      locationOf(op.locationId);
      return {
        ...doc,
        locations: doc.locations.map((l) =>
          l.id === op.locationId ? { ...l, image: op.image, versions: nextVersions(l, op.image, op) } : l,
        ),
      };
    }
    case "set_shot_assets": {
      const i = doc.shots.findIndex((s) => s.id === op.shotId);
      if (i < 0) throw new AssetError(`There is no shot "${op.shotId}".`);
      const products = [...new Set(op.products)];
      products.forEach(productOf);
      if (op.location !== null) locationOf(op.location);
      const shots = [...doc.shots];
      shots[i] = { ...shots[i], products, location: op.location };
      touched.add(op.shotId);
      return { ...doc, shots };
    }
  }
}

/** One change, validated whole: the result is always a doc `scriptDocSchema` accepts, or an error. */
export function applyAssetOp(doc: ScriptDoc, op: AssetOp): AssetOpResult {
  const touched = new Set<string>();
  let next: ScriptDoc;
  try {
    next = apply(doc, op, touched);
  } catch (e) {
    if (e instanceof AssetError) return { ok: false, error: e.message };
    throw e;
  }
  const parsed = scriptDocSchema.safeParse(next);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That change would break the script." };
  return { ok: true, doc: parsed.data, touchedShotIds: [...touched] };
}
