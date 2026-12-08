import type { UpstreamPreview } from "@/lib/nodes/resolve-inputs";
import { isGeneratedImageType } from "@/lib/nodes/image-node-types";

// ── Types ─────────────────────────────────────────────────────────────────────

type TextPart = {
  type: "text";
  text: string;
};

type ImagePart = {
  type: "image_url";
  image_url: { url: string; detail: "auto" | "high" };
};

export type ContentPart = TextPart | ImagePart;

// A plain string when the message is text-only; a parts array when vision
// attachments are present. Matches the OpenAI SDK's ChatCompletionUserMessageParam.
export type UserContent = string | ContentPart[];

// ── Helpers ───────────────────────────────────────────────────────────────────

// Narrowed to just the fields isVisionAttachment reads, so callers outside the resolve-inputs
// pipeline (e.g. the client-side UpstreamNode used for the credit estimate shown before
// generating) can pass their own upstream shape without an UpstreamPreview cast.
type VisionAttachmentCandidate = Pick<UpstreamPreview, "type" | "fileKind" | "fileUrl" | "useLlm">;

// An image upstream that should be sent via the vision API rather than as text.
// Conditions: file or draw node, image kind, public URL present, useLlm off (operator
// is not in extraction-only mode — the image itself is the intended input). A draw node's
// saved sketch qualifies the same way as an uploaded File image.
export function isVisionAttachment(u: VisionAttachmentCandidate): boolean {
  const hasImageUrl = typeof u.fileUrl === "string" && u.fileUrl.length > 0;
  // File / Draw image uploads (not in extraction-only mode).
  if ((u.type === "file" || u.type === "draw") && u.fileKind === "image" && hasImageUrl && !u.useLlm) {
    return true;
  }
  // An Image Gen still: its output IS the image. It only carries a fileUrl on the video path
  // (mapUpstreamForVideo); the image-Prompt path never sets it, so this cannot fire there.
  if (isGeneratedImageType(u.type) && hasImageUrl) return true;
  // The script's avatar in this shot, as the browser lists it (useMentionUpstream). The server
  // carries the same image as a file row (getPromptUpstream), so both count it in the same place.
  if (u.type === "avatar" && hasImageUrl) return true;
  return false;
}

/**
 * The attached images, in order — the SINGLE definition of `<IMAGE_REF_N>`'s numbering.
 *
 * The prompt's roster, the reference thumbnails and the chips rendered inside the generated prompt
 * must all count the same images in the same order, or a chip shows one photograph while the token
 * beside it binds to another. That mismatch raises no error and is only visible in a clip already
 * paid for, so all three call this rather than filtering for themselves.
 */
export function visionAttachmentsOf<T extends VisionAttachmentCandidate>(items: T[]): T[] {
  return items.filter(isVisionAttachment);
}

function toImagePart(u: UpstreamPreview, detail: ImagePart["image_url"]["detail"] = "auto"): ImagePart {
  return {
    type: "image_url",
    image_url: { url: u.fileUrl!, detail },
  };
}

// ── Public API ────────────────────────────────────────────────────────────────

// Build the user-turn content for an OpenAI chat completion.
//
// Returns a plain string when no vision attachments exist (all upstream content
// was normalised to text by getNodeOutput / compilePrompt).
//
// Returns a multi-part array when image file upstreams are present:
//   [ { type: "text", text: compiledPrompt }, { type: "image_url", ... }, … ]
//
// Document (PDF/DOCX) upstreams without extracted text are already represented
// as a "[File: name]" hint inside the compiled text block — they are not sent
// as URL parts because OpenAI's chat API cannot read arbitrary document URLs.
//
// `labelImages` (D281, the multishot writer only): each image is preceded by "Reference image N:",
// N counted over the same `isVisionAttachment` order as `refEntriesOf`, so the operator's
// Direction ("reference image 2 (kitchen.png)", via resolveRefMentions) points at a picture the
// writer can actually tell apart. Off by default — every other caller's message is unchanged.
//
// D619 — `imageLabels[i]` replaces the plain label with the handle, role and name of picture i.
//
// D319 — labelled images are also sent at `detail: "high"`: the multishot writer now reads a
// storyboard's panels and inventories a background's props, which "auto" can downsample past.
export function buildUserContent(
  compiledText: string,
  upstream: UpstreamPreview[],
  opts: { labelImages?: boolean; imageLabels?: string[] } = {},
): UserContent {
  const visionAttachments = upstream.filter(isVisionAttachment);
  if (visionAttachments.length === 0) return compiledText;

  return [
    { type: "text", text: compiledText },
    ...visionAttachments.flatMap((u, i): ContentPart[] =>
      opts.labelImages
        ? [{ type: "text", text: opts.imageLabels?.[i] ?? `Reference image ${i + 1}:` }, toImagePart(u, "high")]
        : [toImagePart(u)],
    ),
  ];
}

// The image URLs actually sent to the vision API for this request — the same set
// buildUserContent turns into image_url parts. Pure; used to record which
// attachments a generation consumed (model-request.ts).
export function visionAttachmentUrls(upstream: UpstreamPreview[]): string[] {
  return upstream.filter(isVisionAttachment).map((u) => u.fileUrl!);
}
