import type { BrandAssetCategory } from "@/lib/brand-kit/types";
import type { AvatarImageSlot } from "@/lib/avatars/schema";

const MAX_SLUG_LENGTH = 60;

export function sanitizeSlug(input: string): string {
  const stripped = input
    .toLowerCase()
    .replace(/[\\/]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9\-_.]/g, "")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, MAX_SLUG_LENGTH);
  return stripped || "untitled";
}

export function timestampSuffix(now = new Date()): string {
  const iso = now.toISOString();
  return iso.replace(/:/g, "-").replace(".", "-");
}

function splitName(filename: string): { stem: string; ext: string } {
  const idx = filename.lastIndexOf(".");
  if (idx <= 0) return { stem: filename, ext: "" };
  return {
    stem: filename.slice(0, idx),
    ext: filename.slice(idx + 1).toLowerCase(),
  };
}

export function buildStoredName(
  filename?: string,
  override?: { slug?: string; ext?: string },
): string {
  let slug: string;
  let ext: string;
  if (override?.slug !== undefined || override?.ext !== undefined) {
    slug = override.slug ?? "output";
    ext = override.ext ?? "";
  } else if (filename) {
    const parts = splitName(filename);
    slug = sanitizeSlug(parts.stem);
    ext = parts.ext;
  } else {
    slug = "output";
    ext = "";
  }
  const base = `${slug}__${timestampSuffix()}`;
  return ext ? `${base}.${ext}` : base;
}

export function pathForNodeFile(args: {
  clientId: string;
  canvasId: string;
  nodeId: string;
  filename: string;
}): string {
  const name = buildStoredName(args.filename);
  return `clients/${args.clientId}/canvases/${args.canvasId}/nodes/${args.nodeId}/files/${name}`;
}

export function pathForImageGen(args: {
  clientId: string;
  canvasId: string;
  nodeId: string;
  ext: string;
}): string {
  const name = buildStoredName(undefined, { slug: "output", ext: args.ext });
  return `clients/${args.clientId}/canvases/${args.canvasId}/nodes/${args.nodeId}/image-gen/${name}`;
}

// D366 — one async image generation's result and mask. Keyed by generation id (not
// buildStoredName's timestamped name) because the route signs the upload before the task runs.
export function pathForImageGenResult(args: {
  clientId: string;
  canvasId: string;
  nodeId: string;
  generationId: string;
  ext: string;
}): string {
  return `clients/${args.clientId}/canvases/${args.canvasId}/nodes/${args.nodeId}/image-gen/${args.generationId}.${args.ext}`;
}

export function pathForImageGenMask(args: {
  clientId: string;
  canvasId: string;
  nodeId: string;
  generationId: string;
}): string {
  return `clients/${args.clientId}/canvases/${args.canvasId}/nodes/${args.nodeId}/image-gen/${args.generationId}-mask.png`;
}

export function pathForVideoGen(args: {
  clientId: string;
  canvasId: string;
  nodeId: string;
  ext?: string;
}): string {
  const name = buildStoredName(undefined, {
    slug: "output",
    ext: args.ext ?? "mp4",
  });
  return `clients/${args.clientId}/canvases/${args.canvasId}/nodes/${args.nodeId}/video-gen/${name}`;
}

// D282 — the original and re-voiced video of ONE generation. Keyed by generation id (not
// buildStoredName's random name) because the route signs both URLs before the task runs.
export function pathForVideoGenVoice(args: {
  clientId: string;
  canvasId: string;
  nodeId: string;
  generationId: string;
  variant: "original" | "revoiced";
}): string {
  return `clients/${args.clientId}/canvases/${args.canvasId}/nodes/${args.nodeId}/video-gen/${args.generationId}-${args.variant}.mp4`;
}

// D377 — a Dubbing node's stored files: the dubbed video, its audio track (lip sync's input) and
// the lip-synced video. Named by the generation that made them.
export function pathForDubbing(args: {
  clientId: string;
  canvasId: string;
  nodeId: string;
  generationId: string;
  variant: "dubbed" | "dubbed-audio" | "lip-synced";
}): string {
  const ext = args.variant === "dubbed-audio" ? "wav" : "mp4";
  return `clients/${args.clientId}/canvases/${args.canvasId}/nodes/${args.nodeId}/dubbing/${args.generationId}-${args.variant}.${ext}`;
}

// D392 — the Rough Cut Editor's Premiere package, one folder per export job so the file keeps
// its download name (creativeos-reel.zip).
export function pathForEditorExport(args: {
  clientId: string;
  canvasId: string;
  nodeId: string;
  jobId: string;
  /** The package's own name (D416), e.g. "jackfruit-365-reel-2-2026-10-26.zip". */
  fileName: string;
}): string {
  return `clients/${args.clientId}/canvases/${args.canvasId}/nodes/${args.nodeId}/editor/${args.jobId}/${args.fileName}`;
}

export function pathForClientLogo(args: {
  clientId: string;
  filename: string;
}): string {
  const name = buildStoredName(args.filename);
  return `clients/${args.clientId}/logo/${name}`;
}

export function pathForBrandImage(args: {
  clientId: string;
  imageId: string;
  filename: string;
}): string {
  const name = buildStoredName(args.filename);
  return `clients/${args.clientId}/brand-images/${args.imageId}/${name}`;
}

export function pathForKBDocument(args: {
  clientId: string;
  docId: string;
  filename: string;
}): string {
  const name = buildStoredName(args.filename);
  return `clients/${args.clientId}/kb-documents/${args.docId}/${name}`;
}

/**
 * Where a Brand Kit asset lives. The `assetId` is minted before signing and reused as the
 * row id at finalize, so the blob and the row always agree — and a finalize that fails
 * after a successful upload leaves an orphan that is trivially attributable.
 */
export function pathForBrandAsset(args: {
  clientId: string;
  category: BrandAssetCategory;
  assetId: string;
  filename: string;
}): string {
  const name = buildStoredName(args.filename);
  return `clients/${args.clientId}/brand-kit/${args.category}/${args.assetId}/${name}`;
}

/**
 * Where an avatar's uploaded image lives (D287). The slot is part of the path so the finalize
 * route can check that a path signed for the sheet is not recorded as the front.
 */
export function pathForAvatarImage(args: {
  clientId: string;
  avatarId: string;
  slot: AvatarImageSlot;
  filename: string;
}): string {
  const name = buildStoredName(args.filename);
  return `clients/${args.clientId}/avatars/${args.avatarId}/${args.slot}/${name}`;
}

/** An avatar's voice preview clip (D294). Keyed by generation id, not a random name, because
 *  the route signs the upload before the task that writes it runs. */
export function pathForAvatarVoicePreview(args: {
  clientId: string;
  avatarId: string;
  generationId: string;
}): string {
  return `clients/${args.clientId}/avatars/${args.avatarId}/voice-preview/${args.generationId}.mp4`;
}

/** D296 — an avatar's voice reference: the mp3 extracted from its native preview clip. Keyed by
 *  the generation that produced it, beside that clip, so the pair can always be traced to each
 *  other and a regenerated sample never collides with the one it replaces. */
export function pathForAvatarVoiceSample(args: {
  clientId: string;
  avatarId: string;
  generationId: string;
}): string {
  return `clients/${args.clientId}/avatars/${args.avatarId}/voice-sample/${args.generationId}.mp3`;
}

/** D299 — a named voice's reference for Seedance, one per avatar and voice: replacing it for the
 *  same voice overwrites, and another voice gets its own file. */
export function pathForAvatarNamedVoiceSample(args: {
  clientId: string;
  avatarId: string;
  voiceId: string;
}): string {
  const safe = args.voiceId.replace(/[^A-Za-z0-9_-]/g, "");
  return `clients/${args.clientId}/avatars/${args.avatarId}/voice-sample/elevenlabs-${safe}.mp3`;
}

/** Where a Studio-generated avatar image lives — under `generated/`, apart from uploads, so
 *  the upload finalize route's prefix check can never be satisfied by a generated object. */
export function pathForAvatarGenerated(args: {
  clientId: string;
  avatarId: string;
  slot: AvatarImageSlot;
  ext: string;
  /** D340 — "view-left", "strip": four views upload at once, so each gets its own name. */
  name?: string;
}): string {
  const name = buildStoredName(undefined, { slug: args.name ?? "output", ext: args.ext });
  return `clients/${args.clientId}/avatars/${args.avatarId}/generated/${args.slot}/${name}`;
}

/**
 * Where a review annotation's painted overlay lives — under the node it annotates, so the
 * mask sits beside the image or video it marks up.
 *
 * No timestamp suffix, unlike the upload paths: an annotation asset is immutable and
 * uniquely named by (decision, seq), the same reasoning as pathForMarketThumb.
 *
 * D249: video annotations store no captured still, so the mask is the only asset.
 */
export function pathForReviewAnnotation(args: {
  clientId: string;
  canvasId: string;
  nodeId: string;
  decisionId: string;
  seq: number;
}): string {
  return `clients/${args.clientId}/canvases/${args.canvasId}/nodes/${args.nodeId}/review-annotations/${args.decisionId}/${args.seq}-mask.png`;
}

/** D603 — where a canvas copilot keeps the pictures attached in its chat. A turn accepts only
 *  picture addresses under this folder. */
export function canvasCopilotPrefix(clientId: string, canvasId: string): string {
  return `clients/${clientId}/canvases/${canvasId}/copilot/`;
}

/** D605 — one picture attached in a canvas copilot's chat, named by the id the sign route minted. */
export function pathForCanvasCopilotImage(args: {
  clientId: string;
  canvasId: string;
  id: string;
  ext: string;
}): string {
  return `${canvasCopilotPrefix(args.clientId, args.canvasId)}${args.id}.${args.ext}`;
}

export function clientReviewPrefix(args: {
  clientId: string;
  canvasId: string;
  nodeId: string;
}): string {
  return `clients/${args.clientId}/canvases/${args.canvasId}/nodes/${args.nodeId}/client-review/`;
}

// D309: the uploaded cut a client reviews. One per node; a new cut is a new node.
export function pathForClientReviewCut(args: {
  clientId: string;
  canvasId: string;
  nodeId: string;
  ext: string;
}): string {
  const name = buildStoredName(undefined, { slug: "cut", ext: args.ext });
  return `${clientReviewPrefix(args)}${name}`;
}

export function pathForMarketThumb(args: {
  clientId: string;
  itemId: string;
  ext: string;
}): string {
  return `clients/${args.clientId}/market/thumbs/${args.itemId}.${args.ext}`;
}

/**
 * The archived MEDIA for a market reference — the video or full-resolution still
 * itself, not the preview (D264).
 *
 * Deterministic per item for the same reason as pathForMarketThumb: the archive is
 * retried by the nightly sweep, and a path that varied per attempt would leave an
 * orphaned object in the bucket on every failure.
 */
export function pathForMarketMedia(args: {
  clientId: string;
  itemId: string;
  ext: string;
}): string {
  return `clients/${args.clientId}/market/media/${args.itemId}.${args.ext}`;
}

// The content types the archive actually encounters: mp4 from both providers, and
// stills for image posts and pins. Anything else still stores — losing verified bytes
// over an unrecognised header would be the wrong trade.
const MEDIA_EXT_BY_TYPE: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  // Brand asset import (D302): website logos are often SVG, Shopify serves AVIF.
  "image/svg+xml": "svg",
  "image/avif": "avif",
};

/** File extension for a response's content-type, tolerating `; charset=…` and casing. */
export function extForContentType(contentType: string): string {
  return MEDIA_EXT_BY_TYPE[contentType.split(";")[0].trim().toLowerCase()] ?? "bin";
}

/** The content type a file extension is stored under, the reverse of extForContentType ("jpeg"
 *  reads as "jpg"); "" when unknown. For a browser that gave a file no type (R17). */
export function contentTypeForExt(ext: string): string {
  const lower = ext.toLowerCase();
  const canonical = lower === "jpeg" ? "jpg" : lower;
  return Object.entries(MEDIA_EXT_BY_TYPE).find(([, e]) => e === canonical)?.[0] ?? "";
}

/** D338 — a storyboard panel take, under its script, one folder per shot. A shot id is the
 *  script's own text, so it is slugged before it becomes a folder. */
/** D446 — where a script keeps its own product images and location plates. */
export function scriptAssetsPrefix(clientId: string, scriptId: string): string {
  return `clients/${clientId}/scripts/${scriptId}/assets/`;
}

export function pathForScriptAsset(args: { clientId: string; scriptId: string; kind: "products" | "locations"; ext: string }): string {
  const name = buildStoredName(undefined, { slug: args.kind === "products" ? "product" : "location", ext: args.ext });
  return `${scriptAssetsPrefix(args.clientId, args.scriptId)}${args.kind}/${name}`;
}

/** D454 — the house style picture a storyboard Composite re-sends, one fixed file per script and
 *  style version (writing it again overwrites the same bytes). */
export function pathForScriptHouseStyle(args: { clientId: string; scriptId: string; styleId: string }): string {
  return `${scriptAssetsPrefix(args.clientId, args.scriptId)}${sanitizeSlug(args.styleId.replace(/:/g, "-"))}.jpg`;
}

export function pathForScriptPanel(args: { clientId: string; scriptId: string; shotId: string; ext: string }): string {
  const shot = sanitizeSlug(args.shotId).replace(/^[.-]+/, "") || "shot";
  const name = buildStoredName(undefined, { slug: "panel", ext: args.ext });
  return `clients/${args.clientId}/scripts/${args.scriptId}/panels/${shot}/${name}`;
}

/** D700 — a rough sketch of one shot of a reel made from a template. Every draw gets its own name,
 *  so a redraw never overwrites the picture the board is still showing. */
export function pathForReelSketch(args: { clientId: string; reelId: string; shotId: string; ext: string }): string {
  const name = buildStoredName(undefined, { slug: "sketch", ext: args.ext });
  return `clients/${args.clientId}/reels/${args.reelId}/sketches/${args.shotId}/${name}`;
}

/** D715 — the picture of the person in a reel: one more picture the reel is drawn and made from,
 *  kept with the reel. Every one gets its own name, so creating again never overwrites the one in use. */
export function pathForReelPerson(args: { clientId: string; reelId: string; ext: string }): string {
  const name = buildStoredName(undefined, { slug: "person", ext: args.ext });
  return `clients/${args.clientId}/reels/${args.reelId}/person/${name}`;
}

/** True when `path` is a person picture stored for this reel. */
export function isReelPersonPath(path: string, clientId: string, reelId: string): boolean {
  const prefix = `clients/${clientId}/reels/${reelId}/person/`;
  return path.startsWith(prefix) && !path.includes("..") && !path.slice(prefix.length).includes("/");
}

/** D745 — the storyboard sheet of a reel's sketches that a clip was sent. A new name each time, so
 *  an earlier clip keeps the sheet it was made from. */
export function pathForReelSheet(args: { clientId: string; reelId: string }): string {
  const name = buildStoredName(undefined, { slug: "sheet", ext: "jpg" });
  return `clients/${args.clientId}/reels/${args.reelId}/sheets/${name}`;
}

/** D711 — a reel's finished clip, named by the run that made it: a repeated delivery of the same
 *  run writes the same file again rather than a second one. */
export function pathForReelClip(args: { clientId: string; reelId: string; generationId: string; ext: string }): string {
  return `clients/${args.clientId}/reels/${args.reelId}/clips/${args.generationId}.${args.ext}`;
}

/** D730 — a reel's clip, finished. The run's token is in the name, so a finish made again never
 *  overwrites a file someone is watching. */
export function pathForReelFinish(args: { clientId: string; reelId: string; versionId: string; token: string }): string {
  return `clients/${args.clientId}/reels/${args.reelId}/finished/${args.versionId}-${args.token}.mp4`;
}

// ── Reel templates (D658) ──────────────────────────────────────────────
// A concept's example video. The first platform-level paths: a template belongs to no client,
// so these do not sit under `clients/`.
export const TEMPLATE_CLIPS_PREFIX = "templates/clips/";

export function pathForTemplateClip(args: { id: string; ext: string }): string {
  return `${TEMPLATE_CLIPS_PREFIX}${args.id}.${args.ext}`;
}

const TEMPLATE_CLIP_PATH = /^templates\/clips\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|mov|webm)$/;

/** True only for a path pathForTemplateClip could have made: no other folder, no `..`. */
export function isTemplateClipPath(path: string): boolean {
  return TEMPLATE_CLIP_PATH.test(path);
}

// ── Products (template reels, slice 2) ─────────────────────────────────
// A product's pictures sit under the brand that owns them.
export function productPicturesPrefix(clientId: string): string {
  return `clients/${clientId}/products/`;
}

export function pathForProductPicture(args: { clientId: string; id: string; ext: string }): string {
  return `${productPicturesPrefix(args.clientId)}${args.id}.${args.ext}`;
}

/** True only for a path pathForProductPicture could have made for this client: no `..`, no other
 *  client, no other folder. */
export function isProductPicturePath(path: string, clientId: string): boolean {
  const prefix = productPicturesPrefix(clientId);
  if (!path.startsWith(prefix) || path.includes("..")) return false;
  return /^[0-9a-f-]{36}\.(jpg|jpeg|png|webp|avif)$/.test(path.slice(prefix.length));
}
