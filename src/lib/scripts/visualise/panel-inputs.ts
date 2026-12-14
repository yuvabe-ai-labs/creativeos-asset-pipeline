import type { ImageModels } from "@/lib/ai-models/model-lists";
import { AVATAR_VIEWS } from "@/lib/avatars/constants";
import type { AiModelPrice, CreditSettings } from "@/lib/ai-models/types";
import { estimateAvatarImageCredits } from "@/lib/avatars/generation";
import { hasFourViews } from "@/lib/avatars/utils";
import type { Avatar } from "@/lib/avatars/schema";
import type { CastMember, Product, ScriptDoc, Shot } from "@/lib/scripts/schema";
import { PANEL_MODEL_ID } from "./constants";
import { faceKey, shotKey } from "./keys";
import { pickKit, type RegionalKit } from "./kits";
import { buildPanelPrompt, NO_PANEL_ASSETS, type PanelAssets, type PanelPerson, type PanelReference } from "./panel-prompt";
import type { PanelFaces } from "./schema";

// D341, D342 — everything one panel is drawn from, in one pure function. The browser runs it to
// show state, prompt and cost; the draw route runs the same function to draw.

/** D341 — a cast member can be drawn once their avatar is saved, live and has its four views. */
export function castReadyForPanels(avatar: Avatar | null | undefined): avatar is Avatar {
  return Boolean(avatar && !avatar.archivedAt && avatar.status === "ready" && hasFourViews(avatar));
}

/** The model's reference limit, less the one slot the house style image takes. */
export function panelReferenceCap(images: ImageModels, modelId: string = PANEL_MODEL_ID): number {
  return Math.max(0, (images.get(modelId)?.maxReferenceImages ?? 0) - 1);
}

/** Cut at the model's cap, in priority order: every person's Front, then (D449) the shot's location
 *  plate and each product's main picture, then (D627) each person's character sheet (or, without
 *  one, their other views), then product angles. If there is not room for everything, a face, the
 *  place and the product are what is kept (spec §13 risk 4). */
export function selectPanelReferences(people: PanelPerson[], cap: number, assets: PanelAssets = NO_PANEL_ASSETS): PanelReference[] {
  const refs = (p: PanelPerson, front: boolean): PanelReference[] => {
    if (!front && p.sheetUrl) return [{ url: p.sheetUrl, castId: p.castId, view: "sheet" }];
    return p.views.filter((v) => (v.view === "front") === front).map((v) => ({ url: v.url, castId: p.castId, view: v.view }));
  };
  const plate: PanelReference[] = assets.location?.image
    ? [{ url: assets.location.image.url, asset: "location", assetId: assets.location.id }]
    : [];
  const productImages = (main: boolean): PanelReference[] =>
    assets.products.flatMap((p) =>
      p.images
        .map((img, angle) => ({ url: img.url, asset: "product" as const, assetId: p.id, angle }))
        .filter((r) => (r.angle === 0) === main));
  return [
    ...people.flatMap((p) => refs(p, true)),
    ...plate,
    ...productImages(true),
    ...people.flatMap((p) => refs(p, false)),
    ...productImages(false),
  ].slice(0, Math.max(0, cap));
}

/** D449 — the shot's own location and products, from the script. */
export function panelAssets(doc: ScriptDoc, shot: Shot): PanelAssets {
  return {
    location: doc.locations.find((l) => l.id === shot.location) ?? null,
    products: shot.products.map((id) => doc.products.find((p) => p.id === id)).filter((p): p is Product => p !== undefined),
  };
}

export type PanelInputs = {
  people: PanelPerson[];
  references: PanelReference[];
  kit: RegionalKit | null;
  /** The prompt built from the script — what a reset goes back to. */
  prompt: string;
  /** Names of on-screen people whose avatar is not ready yet. */
  waitingFor: string[];
  faces: PanelFaces;
  shotKey: string;
  /** D630 — the shot's key in the other storyboard style, so a take drawn in it reads as a style
   *  change rather than a shot change. */
  otherStyleKey: string;
};

export function panelInputs(input: {
  doc: ScriptDoc;
  shot: Shot;
  avatars: ReadonlyMap<string, Avatar>;
  kits: RegionalKit[];
  cap: number;
}): PanelInputs {
  const { doc, shot, avatars, kits, cap } = input;
  const members = shot.onScreen
    .map((id) => doc.cast.find((c) => c.id === id))
    .filter((c): c is CastMember => Boolean(c));
  const avatarOf = (m: CastMember) => (m.avatarId ? avatars.get(m.avatarId) : undefined);

  const people: PanelPerson[] = members.map((m) => {
    const avatar = avatarOf(m);
    const views = castReadyForPanels(avatar)
      ? AVATAR_VIEWS.map((view) => ({ view, url: avatar.sheetViews![view]!.url }))
      : [];
    // D627 — the character sheet goes with the front face, while it matches the views.
    const sheetUrl = castReadyForPanels(avatar) && avatar.sheet && !avatar.sheetStale ? avatar.sheet.url : null;
    return { castId: m.id, name: m.name, description: m.description, views, sheetUrl };
  });
  const faces: PanelFaces = {};
  for (const m of members) {
    const avatar = avatarOf(m);
    if (avatar) faces[m.id] = { avatarId: avatar.id, faceKey: faceKey(avatar) };
  }
  const assets = panelAssets(doc, shot);
  const references = selectPanelReferences(people, cap, assets);
  const kit = pickKit(kits, doc, shot);
  return {
    people,
    references,
    kit,
    waitingFor: members.filter((m) => !castReadyForPanels(avatarOf(m))).map((m) => m.name),
    faces,
    shotKey: shotKey(doc, shot),
    otherStyleKey: shotKey({ ...doc, storyboardStyle: doc.storyboardStyle === "real" ? "sketch" : "real" }, shot),
    prompt: buildPanelPrompt({ doc, shot, kit, people, references, assets }),
  };
}

/** D346 — a panel bills like any image: the same estimate the draw reserves. `referenceCount`
 *  is the people's views; the house style image the draw adds is counted here too. */
export function estimatePanelCredits(
  images: ImageModels,
  price: AiModelPrice | null,
  referenceCount: number,
  aspect: string,
  settings: CreditSettings | null,
  modelId: string = PANEL_MODEL_ID,
): number | null {
  return estimateAvatarImageCredits(images, price, { modelId, aspect, referenceCount: referenceCount + 1 }, settings);
}
