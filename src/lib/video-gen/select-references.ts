import type { ImageRole } from "./assign-image-roles";

// D308 — which images a video request sends as references, decided once and shared: the Video Gen
// focus view shows the result and the video-generate route sends it. A model takes a fixed number
// of references (Omni 12, fewer with frames; Kling 5, Veo 3); this used to be a silent `splice` that kept the first N,
// which dropped the avatar (added last) and left prompt citations pointing at images never sent.
//
// Pure: no I/O. Frames are not references and pass through untouched.

export type SelectReferencesInput = {
  /** The images, in the order the prompt numbers them. */
  images: { id: string }[];
  roles: Record<string, ImageRole>;
  /** The model's maxReferenceImages. */
  cap: number;
  /** The model's name, for the reasons the operator reads. */
  modelLabel: string;
  /** Images the prompt cites — second in priority, after the avatar's front. */
  citedIds?: ReadonlySet<string>;
  avatarFrontId?: string | null;
  avatarSheetId?: string | null;
  /** D450 — a script's main packshots and location plates: after cited images, before the sheet. */
  assetMainIds?: ReadonlySet<string>;
  /** D450 — a product's other angles: after the sheet, before the rest. */
  assetAngleIds?: ReadonlySet<string>;
  /** D452 — the clip's storyboard panels: last of all, after every real picture. */
  storyboardIds?: ReadonlySet<string>;
  /** Images this model cannot take at all, each with the reason (e.g. the sheet on Seedance). */
  unusable?: ReadonlyMap<string, string>;
  /** The model's rules forbid frames and references together (areFramesAndRefsExclusive): with a
   *  frame set, no image goes as a reference. */
  framesExcludeReferences?: boolean;
};

export type LeftOut = { id: string; reason: string };

export type SelectedReferences = {
  /** What is sent, in prompt order. */
  sent: string[];
  /** Every non-frame image not sent, with why — in prompt order. */
  leftOut: LeftOut[];
  /** How many images were explicitly marked as references beyond the cap. */
  overCap: number;
};

/**
 * D428 — how many references this request may send, given its frames. The model's
 * maxReferenceImages unless it declares maxImagesWithFrames, in which case each frame set takes
 * one of those slots (Omni: 12 references alone, 6 with a start frame, 5 with both).
 */
export function referenceCapFor(
  inputs: { maxReferenceImages: number; maxImagesWithFrames?: number },
  frames: { hasStartFrame: boolean; hasEndFrame: boolean },
): number {
  const frameCount = Number(frames.hasStartFrame) + Number(frames.hasEndFrame);
  if (inputs.maxImagesWithFrames === undefined || frameCount === 0) return inputs.maxReferenceImages;
  return Math.max(0, Math.min(inputs.maxReferenceImages, inputs.maxImagesWithFrames - frameCount));
}

/** The virtual id of an avatar's profile sheet, next to its front (the Avatar node's own id). */
export const avatarSheetId = (avatarNodeId: string): string => `${avatarNodeId}:sheet`;

/** D436 — every avatar sheet among these images, each refused with the reason (Seedance takes no
 *  profile sheets). By id, so a second wired avatar's sheet is caught as well as the presenter's. */
export function sheetsUnusable(imageIds: readonly string[], reason: string): Map<string, string> | undefined {
  const sheets = imageIds.filter((id) => id.endsWith(":sheet"));
  return sheets.length > 0 ? new Map(sheets.map((id) => [id, reason])) : undefined;
}

/** D625 — why a script's storyboard sketch is not sent: it guides the prompt writer only. */
// D632 — a real storyboard sheet of frames is held back too: the model would play the grid.
export const SKETCH_NOT_SENT = "A storyboard panel guides the prompt writer only; sent to the video model, a sketch turns the clip into a drawing and a sheet of frames into a grid";

/** The references never sent, with why: (D625) a script's storyboard sketches, on every model, and
 *  the profile sheets on Seedance. The focus view and the route use this one rule. */
export function unusableReferences(
  imageIds: readonly string[],
  opts: { provider: string | undefined; storyboardIds: ReadonlySet<string> },
): Map<string, string> | undefined {
  const map = new Map<string, string>(opts.provider === "seedance" ? sheetsUnusable(imageIds, "Seedance can't use the profile sheet") ?? [] : []);
  for (const id of imageIds) if (opts.storyboardIds.has(id)) map.set(id, SKETCH_NOT_SENT);
  return map.size > 0 ? map : undefined;
}

export function selectReferences(input: SelectReferencesInput): SelectedReferences {
  const { images, roles, cap, modelLabel } = input;
  const reasons = new Map<string, string>();
  const chosen = new Set<string>();
  let overCap = 0;
  const noRoom = `No room: ${modelLabel} takes ${cap}`;

  // Candidates: everything that is not a frame.
  const candidates = images.filter(({ id }) => roles[id] !== "start_frame" && roles[id] !== "end_frame");

  if (cap <= 0) {
    for (const { id } of candidates) reasons.set(id, `${modelLabel} takes no reference images`);
    return finish();
  }
  const hasFrame = images.some(({ id }) => roles[id] === "start_frame" || roles[id] === "end_frame");
  if (input.framesExcludeReferences && hasFrame) {
    for (const { id } of candidates) {
      reasons.set(id, `${modelLabel} can't use references with a start or end frame`);
    }
    return finish();
  }

  // Never sent: turned off, or not usable on this model.
  const open = candidates.filter(({ id }) => {
    if (roles[id] === "off") return reasons.set(id, "Turned off"), false;
    const unusable = input.unusable?.get(id);
    if (unusable) return reasons.set(id, unusable), false;
    return true;
  });

  // The operator's explicit references first, in order, up to the cap.
  for (const { id } of open) {
    if (roles[id] !== "reference") continue;
    if (chosen.size < cap) chosen.add(id);
    else {
      overCap += 1;
      reasons.set(id, noRoom);
    }
  }

  // Then the free slots, by priority: the avatar's front, cited images, (D450) the script's main
  // packshots and plates, the avatar's sheet, (D450) other product angles, the rest. Kling's five go
  // to the face, the product and the place before a third angle.
  const rank = (id: string): number => {
    if (id === input.avatarFrontId) return 0;
    if (input.citedIds?.has(id)) return 1;
    if (input.assetMainIds?.has(id)) return 2;
    if (id === input.avatarSheetId) return 3;
    if (input.assetAngleIds?.has(id)) return 4;
    if (input.storyboardIds?.has(id)) return 6;
    return 5;
  };
  const unassigned = open
    .map(({ id }, order) => ({ id, order }))
    .filter(({ id }) => roles[id] !== "reference")
    .sort((a, b) => rank(a.id) - rank(b.id) || a.order - b.order);
  for (const { id } of unassigned) {
    if (chosen.size < cap) chosen.add(id);
    else reasons.set(id, noRoom);
  }

  return finish();

  function finish(): SelectedReferences {
    return {
      sent: images.map(({ id }) => id).filter((id) => chosen.has(id)),
      leftOut: images.filter(({ id }) => reasons.has(id)).map(({ id }) => ({ id, reason: reasons.get(id)! })),
      overCap,
    };
  }
}
