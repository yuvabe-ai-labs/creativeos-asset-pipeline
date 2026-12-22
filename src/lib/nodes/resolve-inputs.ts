import "server-only";
import { getNodeActiveKB, getNodeData, getScriptNodeShots, getUpstreamOutputs } from "@/lib/db/nodes";
import { getScriptPeople, type ScriptPeople } from "@/lib/db/scripts";
import { castBlock, linesBlock, type DialogueLine, type DialoguePerson } from "@/lib/dialogue/lines";
import { EMPTY_STORY, foodBlock, onScreenLine, placeSequenceVoiceover, reelTypeBlock, scriptShotLine, storyBlock, storyForCuts, type MultishotStory } from "@/lib/nodes/multishot-story";
import { getImageGenUpstream, getPromptUpstream, getPromptUpstreamWithPeople, type ShotPersonWithAvatar } from "@/lib/avatars/presenter-server";
import { buildParseContext, normalizeSlices, type KBSliceKey } from "@/lib/kb/parse-context";
import { getNodeOutput, renderShotForImage } from "@/lib/nodes/node-output";
import { renderShotForVideo } from "@/lib/nodes/render-shot-for-video";
import { SINGLE_TAKE_LINE } from "@/prompts/video-prompt-generate";
import { selectImageUpstreams } from "@/lib/nodes/shot-compose";
import type { ReelScript, VoLine } from "@/lib/nodes/reel-script";
import type { MultishotCut } from "@/lib/nodes/multishot-cuts";
import { multishotCameraProse } from "@/lib/nodes/multishot-camera";
import { describeVoLineForWriter, multishotVoiceover } from "@/lib/nodes/voiceover";
import { isGeneratedImageType } from "@/lib/nodes/image-node-types";
import { scriptAssetTagOf } from "@/lib/scripts/asset-nodes";

const TYPE_LABEL: Record<string, string> = {
  script: "Script",
  text: "Note",
  prompt: "Prompt",
  file: "File",
  shot: "Shot",
  draw: "Sketch",
  "image-gen": "Image",
  composite: "Composite",
  "video-prompt": "Motion Prompt",
  multishot: "Multishot",
};

/** D299 — the avatar's virtual row is labelled "Avatar", so the roster reads
 *  "Presenter: Riya" rather than "File: Riya". */
function labelOf(u: { type: string; data: Record<string, unknown> }): string {
  if (u.data.presenter === "sheet") return "Avatar sheet";
  // D450 — a script's product or location picture reads as what it is: "Product: Brandname pouch".
  const asset = (u.data.scriptAsset as { kind?: string } | undefined)?.kind;
  if (asset === "product") return "Product";
  if (asset === "location") return "Location";
  if (asset === "storyboard") return "Storyboard";
  return u.data.presenter === true ? "Avatar" : TYPE_LABEL[u.type] ?? u.type;
}

export type UpstreamPreview = {
  nodeId: string;
  versionId: string | null;
  label: string;
  type: string;
  text: string;
  fileUrl?: string;
  fileKind?: string;
  useLlm?: boolean;
  /** BUG-010 — the image's own name (title or filename), used to label a stored citation. */
  name?: string;
  /** D619 — what this picture is, for the multishot writer's labels. Set on picture rows only. */
  picture?: { source: PictureSource; name: string | null };
};

export type ResolvedPromptInputs = {
  clientContext: string;
  kbVersionId: string | null;
  slices: KBSliceKey[];
  upstream: UpstreamPreview[];
};

// resolveInputs for the Prompt node: ambient client KB (walk node->canvas->client,
// reuse the Script pipeline) + upstream edge outputs (each normalized to text).
// Returns null when the node is missing (lets routes 404 during the autosave race).
export async function resolvePromptInputs(
  nodeId: string,
  slicesInput: unknown,
): Promise<ResolvedPromptInputs | null> {
  const kbCtx = await getNodeActiveKB(nodeId);
  if (!kbCtx) return null;

  const slices = normalizeSlices(slicesInput);
  const clientContext = kbCtx.kb ? buildParseContext(kbCtx.kb, slices) : "";

  // D299 — with the presenter as a virtual input when it is in the shot.
  const ups = await getPromptUpstream(nodeId);

  // A Shot already carries the full reel script narrowed to its one shot (D21), so
  // we do NOT walk to its parent Script — that would pass the entire reel (all shots)
  // into every per-shot image prompt. Each upstream contributes only itself.
  const upstream = ups.map((u) => ({
    nodeId: u.nodeId,
    versionId: u.versionId,
    label: labelOf(u),
    type: u.type,
    // Only the presenter's row is named here: the image-Prompt roster never named file nodes, and
    // this keeps every other node's prompt text exactly as it was.
    ...(u.data.presenter && typeof u.data.title === "string" ? { name: u.data.title } : {}),
    text: getNodeOutput({ type: u.type, data: u.data, activeOutput: u.activeOutput }),
    fileUrl:
      u.type === "file" || u.type === "draw"
        ? (u.data.fileUrl as string | undefined)
        : undefined,
    fileKind:
      u.type === "file" || u.type === "draw"
        ? (u.data.fileKind as string | undefined)
        : undefined,
    useLlm: u.type === "file" ? (u.data.useLlm as boolean | undefined) : undefined,
  }));
  // Note: we do NOT drop empty-output upstreams here. `compilePrompt` already skips
  // empty-text blocks when building the model payload, and keeping them lets the UI
  // distinguish "connected but no output yet" from "not connected at all".

  return { clientContext, kbVersionId: kbCtx.kbVersionId, slices, upstream };
}

// resolveInputs for the Image Gen focus view's Connected rail: the rows image-generate sends
// (getImageGenUpstream) — a wired Avatar as its front then its fresh sheet ("Avatar", "Avatar
// sheet") — each image with its URL. No KB: an Image Gen node has no ambient context. A generated image's
// output is its URL, so it travels as fileUrl, never as text.
export async function resolveImageGenInputs(nodeId: string): Promise<UpstreamPreview[]> {
  const ups = await getImageGenUpstream(nodeId);
  return ups.map((u) => {
    const generated = isGeneratedImageType(u.type);
    const isFile = u.type === "file" || u.type === "draw";
    return {
      nodeId: u.nodeId,
      versionId: u.versionId,
      label: labelOf(u),
      type: u.type,
      text: generated ? "" : getNodeOutput({ type: u.type, data: u.data, activeOutput: u.activeOutput }),
      fileUrl: isFile
        ? (u.data.fileUrl as string | undefined)
        : generated && typeof u.activeOutput === "string"
          ? u.activeOutput
          : undefined,
      fileKind: isFile ? (u.data.fileKind as string | undefined) : generated ? "image" : undefined,
      useLlm: u.type === "file" ? (u.data.useLlm as boolean | undefined) : undefined,
    };
  });
}

export type RawUpstream = {
  nodeId: string;
  versionId: string | null;
  type: string;
  data: Record<string, unknown>;
  activeOutput: unknown;
};

export type PictureSource =
  | "avatar" | "avatar-sheet" | "product" | "product-angle" | "location"
  | "storyboard" | "still" | "generated" | "sketch" | "upload";

/** D619 — what the canvas knows about a picture row: its source, and its name when it has one. */
export function pictureOf(u: RawUpstream): { source: PictureSource; name: string | null } {
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const title = text(u.data.title);
  if (u.data.presenter === "sheet") return { source: "avatar-sheet", name: title };
  if (u.data.presenter === true) return { source: "avatar", name: title };
  const tag = scriptAssetTagOf(u.data);
  if (tag?.kind === "product") return { source: tag.angle > 0 ? "product-angle" : "product", name: tag.name };
  if (tag?.kind === "location") return { source: "location", name: tag.name };
  if (tag?.kind === "storyboard") return { source: "storyboard", name: tag.name };
  if (tag?.kind === "still") return { source: "still", name: tag.name };
  if (isGeneratedImageType(u.type)) return { source: "generated", name: title };
  if (u.type === "draw") return { source: "sketch", name: title };
  return { source: "upload", name: title ?? text(u.data.filename) };
}

// Pure mapping of one upstream node into a video-prompt UpstreamPreview. Differs from the
// image path in two ways: a Shot renders via renderShotForVideo (action/objective, not the
// D23 image slice), and an Image Gen still travels as a VISION fileUrl with no text leak.
export function mapUpstreamForVideo(u: RawUpstream): UpstreamPreview {
  const base: UpstreamPreview = {
    nodeId: u.nodeId,
    versionId: u.versionId,
    label: labelOf(u),
    type: u.type,
    text: "",
  };
  const titled = typeof u.data.title === "string" ? u.data.title.trim() : "";
  const filed = typeof u.data.filename === "string" ? u.data.filename.trim() : "";
  const name = titled || filed || undefined;

  if (isGeneratedImageType(u.type)) {
    // The still's URL is the active output (a string). Feed it as vision, never as text.
    const url = typeof u.activeOutput === "string" ? u.activeOutput : undefined;
    return {
      ...base, text: "", fileUrl: url, fileKind: "image", ...(name ? { name } : {}),
      picture: pictureOf(u),
    };
  }
  if (u.type === "shot") {
    // D229 — a Shot is always ONE continuous take now; there is no flag left to branch on. A
    // multishot GENERATION lives on its own dedicated node type instead (which does not feed this
    // path — Phase 2's renderPlan). Omni still needs telling explicitly, because it cuts by default.
    const script = (u.data.script ?? null) as ReelScript | null;
    const action = renderShotForVideo(script);
    return { ...base, text: action ? `${action}\n${SINGLE_TAKE_LINE}` : "" };
  }
  if (u.type === "file" || u.type === "draw") {
    return {
      ...base,
      text: getNodeOutput({ type: u.type, data: u.data, activeOutput: u.activeOutput }),
      fileUrl: u.data.fileUrl as string | undefined,
      fileKind: u.data.fileKind as string | undefined,
      useLlm: u.type === "file" ? (u.data.useLlm as boolean | undefined) : undefined,
      ...(name ? { name } : {}),
      picture: pictureOf(u),
    };
  }
  return { ...base, text: getNodeOutput({ type: u.type, data: u.data, activeOutput: u.activeOutput }) };
}

// resolveInputs for the Video Prompt node: ambient client KB + upstream edge outputs, mapped
// for motion (shots → action/objective; Image Gen still → vision frame). Mirrors
// resolvePromptInputs but leaves the image-Prompt path untouched.
export async function resolveVideoPromptInputs(
  nodeId: string,
  slicesInput: unknown,
): Promise<ResolvedPromptInputs | null> {
  const kbCtx = await getNodeActiveKB(nodeId);
  if (!kbCtx) return null;

  const slices = normalizeSlices(slicesInput);
  const clientContext = kbCtx.kb ? buildParseContext(kbCtx.kb, slices) : "";

  const ups = await getPromptUpstream(nodeId);
  const upstream = ups.map((u) =>
    mapUpstreamForVideo({
      nodeId: u.nodeId,
      versionId: u.versionId,
      type: u.type,
      data: u.data,
      activeOutput: u.activeOutput,
    }),
  );

  return { clientContext, kbVersionId: kbCtx.kbVersionId, slices, upstream };
}

// resolveInputs for the Shot Composer (D28). The seed comes from the Shot's OWN data.script
// (renderShotForImage = the D23 trim) — NOT an upstream walk, so the dashed Script->Shot
// lineage edge is never followed (seed-and-fork, D21). Grounding images come only from
// image-typed upstreams. Returns null when the node is missing (lets the route 404).
export async function resolveShotComposeInputs(
  nodeId: string,
  slicesInput: unknown,
): Promise<{
  seedText: string;
  clientContext: string;
  kbVersionId: string | null;
  slices: KBSliceKey[];
  imageUpstream: UpstreamPreview[];
} | null> {
  const kbCtx = await getNodeActiveKB(nodeId);
  if (!kbCtx) return null;

  const data = await getNodeData(nodeId);
  const script = (data?.script ?? null) as ReelScript | null;
  const seedText = renderShotForImage(script);

  const slices = normalizeSlices(slicesInput);
  const clientContext = kbCtx.kb ? buildParseContext(kbCtx.kb, slices) : "";

  const ups = await getUpstreamOutputs(nodeId);
  const imageUpstream = selectImageUpstreams(
    ups.map((u) => ({
      nodeId: u.nodeId, type: u.type, data: u.data, activeOutput: u.activeOutput, versionId: u.versionId,
    })),
  );

  return {
    seedText,
    clientContext,
    kbVersionId: kbCtx.kbVersionId,
    slices,
    imageUpstream,
  };
}

export type ResolvedMultishotInputs = {
  clientContext: string;
  kbVersionId: string | null;
  slices: KBSliceKey[];
  upstream: UpstreamPreview[];
  /** The upstream Multishot node's cut list — the shots this plan must cover. */
  cuts: MultishotCut[];
  /** D236 — the upstream Multishot node's chosen model. Undefined = the default (Gemini Omni). */
  targetModel: string | undefined;
  /**
   * D262 — the script's production notes (`visual_script.execution_refinement` on the Multishot
   * node's envelope): where a script states lighting, grade and time of day. The look may only be
   * written from stated direction, so this has to reach the writer. Empty when the script has none.
   */
  scriptNotes: string;
  /** D621 — the story around these shots: the reel's purpose, the script shots before, who is on screen. */
  story: MultishotStory;
  /** D286 — the upstream Multishot node's lines spanning every shot. */
  sequenceVoiceover?: VoLine[];
  /** D686 — the saved script the shots came from, its cast and on-screen lists, and which script
   *  shot each cut is (by position). Null when the Multishot did not come from a saved script. */
  script?: MultishotScript | null;
  /** D686 — the avatars on the script and whether each is in this clip (plan 1's People list). */
  people?: ShotPersonWithAvatar[];
};

/** D686 — what a Multishot write knows of the saved script behind its shots. */
export type MultishotScript = { scriptId: string; people: ScriptPeople; shotIndexes: number[] };

/**
 * Inputs for the Multishot Prompt node. Sibling of `resolveVideoPromptInputs`, and separate for
 * the same reason the node types are: the cut list has no analogue on the single-take path, and
 * threading an optional one through would put a branch in every caller.
 */
export async function resolveMultishotPromptInputs(
  nodeId: string,
  slicesInput: unknown,
): Promise<ResolvedMultishotInputs | null> {
  const kbCtx = await getNodeActiveKB(nodeId);
  if (!kbCtx) return null;

  const slices = normalizeSlices(slicesInput);
  const clientContext = kbCtx.kb ? buildParseContext(kbCtx.kb, slices) : "";

  const { ups, people } = await getPromptUpstreamWithPeople(nodeId);
  const upstream = ups.map((u) => mapUpstreamForVideo(u));
  const source = ups.find((u) => u.type === "multishot");
  // Beyond `id` truthiness, also require the two fields buildMultishotUserTurn reads
  // unconditionally (cut.text.trim(), `${cut.seconds}s`) to actually be the types it assumes —
  // a malformed cut that slipped past a looser filter throws inside buildMultishotUserTurn,
  // which runs outside the route's try/catch and would surface as an unhandled 500 instead of
  // the route's existing 400 "no shots" path.
  const cuts = ((source?.data.cuts ?? []) as MultishotCut[]).filter(
    (c) => c && c.id && typeof c.text === "string" && typeof c.seconds === "number",
  );
  const targetModel =
    typeof source?.data.targetModel === "string" ? source.data.targetModel : undefined;
  const script = source?.data.script as ReelScript | undefined;
  const notes = script?.visual_script?.execution_refinement;
  const scriptNotes = typeof notes === "string" ? notes : "";
  const { story, script: savedScript } = await loadMultishotScript(source?.data, cuts.map((c) => c.id), script, kbCtx.clientId);

  return {
    clientContext,
    kbVersionId: kbCtx.kbVersionId,
    slices,
    upstream,
    cuts,
    targetModel,
    scriptNotes,
    story,
    // D307 — the Multishot's one voiceover list, with any lines an older node left on its cuts.
    // D629 — a speaker the script keeps out of every shot is told to the writer as off-screen.
    sequenceVoiceover: source ? placeSequenceVoiceover(multishotVoiceover(source.data), story, cuts.map((c) => c.id)) : undefined,
    script: savedScript,
    people,
  };
}

/**
 * D621 — who the shots follow: the script around them. Two reads, only when the Multishot node came
 * from a script; a failed read leaves the writer without it, never fails the write.
 */
export async function loadMultishotStory(
  data: Record<string, unknown> | undefined,
  cutIds: string[],
  script: ReelScript | undefined,
  clientId: string,
): Promise<MultishotStory> {
  return (await loadMultishotScript(data, cutIds, script, clientId)).story;
}

/** D686 — the story, and the saved script it was read from, from the same two reads. */
export async function loadMultishotScript(
  data: Record<string, unknown> | undefined,
  cutIds: string[],
  script: ReelScript | undefined,
  clientId: string,
): Promise<{ story: MultishotStory; script: MultishotScript | null }> {
  const purpose = typeof script?.strategic_objective === "string" ? script.strategic_objective : "";
  const none = { story: { ...EMPTY_STORY, purpose: purpose.trim() }, script: null };
  const seeded = data?.seededFrom as { scriptNodeId?: unknown; shotIndexes?: unknown } | undefined;
  if (typeof seeded?.scriptNodeId !== "string") return none;
  try {
    const node = await getScriptNodeShots(seeded.scriptNodeId, clientId);
    if (!node) return none;
    const people = node.scriptId ? await getScriptPeople(clientId, node.scriptId) : null;
    const shotIndexes = Array.isArray(seeded.shotIndexes) ? seeded.shotIndexes.filter((i): i is number => typeof i === "number") : [];
    return {
      story: storyForCuts({ cutIds, shotIndexes, scriptShots: node.shots, purpose, people }),
      script: node.scriptId && people ? { scriptId: node.scriptId, people, shotIndexes } : null,
    };
  } catch (e) {
    console.error("[multishot-story]", e instanceof Error ? e.message : e);
    return none;
  }
}

/**
 * The user turn. Each cut's own steer sits WITH that cut rather than in a parallel list, so the
 * writer never has to align two orderings — which is exactly the mistake that produces a beat
 * written against the wrong shot's instruction.
 */
export function buildMultishotUserTurn(args: {
  clientContext: string;
  upstream: UpstreamPreview[];
  cuts: MultishotCut[];
  instruction: string;
  cutInstructions: Record<string, string>;
  /** D262 — the script's production notes. Optional so a caller with none need not pass it. */
  scriptNotes?: string;
  /**
   * D267 (Task 5) — the writer's own per-cut character ceiling (Kling: 512; `null`/absent = no
   * vendor-stated limit), so the "Room for your beat" hint below can tell it how much of that
   * budget its own voiceover already spends. Mirrors `MultishotCapability.maxCutChars`
   * (src/lib/nodes/multishot-models.ts).
   */
  maxCutChars?: number | null;
  /** D286 — lines that play over every shot. Stated once, above the shots, never per shot. */
  sequenceVoiceover?: VoLine[];
  /** D442 — the operator's "Rules for every shot" (the plan's `look`). The writer obeys them. */
  rules?: string;
  /** D621 — who the shots follow. Optional so a caller with none need not pass it. */
  story?: MultishotStory;
  /** D652 — the camera move the operator chose per shot (VIDEO_CONTROLS value), by cut id. */
  cameras?: Record<string, string>;
  /** D686 — the people of the clip and the lines by id, which the writer places shot by shot. With
   *  lines, they replace the sequence voiceover block. */
  dialogue?: { people: DialoguePerson[]; lines: DialogueLine[] };
}): string {
  const blocks: string[] = [];

  if (args.clientContext.trim()) blocks.push(`Brand context:\n${args.clientContext.trim()}`);

  // Labelled as the script's own, so the writer can tell stated look direction (usable) from the
  // brand context above it (not a source of setting).
  const notes = (args.scriptNotes ?? "").trim();
  // D458 — a camera note in them ("handheld, top-down on the bowl") is for its own shot: on Reel 07
  // the writer opened every beat with it.
  // D617 — the same goes for a setting: "a dark tech studio" was written into every interior beat.
  if (notes) blocks.push(`The script's production notes (the reel as a whole; a setting, look or camera note in them is only for the shots it fits):\n${notes}`);

  const rules = (args.rules ?? "").trim();
  if (rules) {
    blocks.push(
      `Rules for every shot (added above your beats as written; obey them, never restate them):\n${rules}`,
    );
  }

  for (const u of args.upstream) {
    if (!u.text.trim()) continue;
    // The Multishot node is the source of `args.cuts`, which get their own block below with the
    // cutIds and per-shot steers the writer must echo. Since getNodeOutput learned to render a
    // cut ladder as text, this loop would otherwise state every shot a second time, in a second
    // format, with no cutIds — inviting the writer to answer the wrong one.
    if (u.type === "multishot") continue;
    blocks.push(`${u.label}:\n${u.text.trim()}`);
  }

  const shots = args.cuts
    .map((cut, i) => {
      const lines = [
        `Shot ${i + 1} — cutId: ${cut.id} — ${cut.seconds}s`,
        `  Shot text: ${cut.text.trim() || "(none — write it from the sequence context)"}`,
      ];
      const scriptShot = args.story ? scriptShotLine(args.story, cut.id) : "";
      if (scriptShot) lines.push(scriptShot);
      const onScreen = args.story ? onScreenLine(args.story, cut.id) : "";
      if (onScreen) lines.push(onScreen);
      const steer = (args.cutInstructions[cut.id] ?? "").trim();
      if (steer) lines.push(`  Operator's order for THIS shot (write it into this beat): ${steer}`);
      // D652 — code adds the chosen move to the beat, so the writer must not write a second one.
      const camera = multishotCameraProse(args.cameras?.[cut.id]);
      if (camera) {
        lines.push(
          `  Camera chosen by the operator (added to this beat for you): ${camera}. Write no camera move, framing change or zoom in this beat.`,
        );
      }

      // D307 — no voiceover rides a cut; every line is in the sequence block below.

      return lines.join("\n");
    })
    .join("\n\n");

  // D286 — WHAT is spoken across the whole clip, so the writer keeps faces silent for narration
  // (MULTISHOT_LINES, multishot-prompt-generate.ts). Never an instruction to write the words — renderPlan puts them on the
  // wire once, above the ladder.
  const spanning = (args.sequenceVoiceover ?? []).filter((l) => l.text.trim());
  if (args.dialogue && args.dialogue.lines.length > 0) {
    // D686 — the writer places each line by id; renderPlan puts the words in the shot it chose.
    const cast = castBlock(args.dialogue.people);
    if (cast) blocks.push(cast);
    blocks.push(linesBlock(args.dialogue.lines, args.dialogue.people));
  } else if (spanning.length > 0) {
    blocks.push(
      "Voiceover across the whole sequence — it plays over every shot below, not over any one of them. Do not write these words into any beat:\n" +
        spanning.map((l) => `  ${describeVoLineForWriter(l)}`).join("\n"),
    );
  }

  // D623 — the reel type's rules and the people's manners rank with the production notes, so they
  // come before the direction that outranks them.
  const reelType = args.story ? reelTypeBlock(args.story) : "";
  if (reelType) blocks.push(reelType);
  // D634 — beside the reel type's rules: how the food is made and the products as they are.
  const food = args.story ? foodBlock(args.story) : "";
  if (food) blocks.push(food);

  // D455, D616 — the video model never reads the direction, so it is framed as orders the beats
  // carry. Placed last before the shots, so it is the freshest thing the writer reads before writing.
  if (args.instruction.trim()) {
    blocks.push(
      `The operator's direction. It outranks everything above and the shot text. These are orders: write each one into every beat it touches (FOLLOWING THE DIRECTION).\n${args.instruction.trim()}`,
    );
  }

  // D621 — right before the shots, so the writer reads whose story it is as it reaches them.
  const story = args.story ? storyBlock(args.story) : "";
  if (story) blocks.push(story);

  blocks.push(`Shots (return exactly one beat per shot, echoing each cutId):\n${shots}`);

  return blocks.join("\n\n");
}
