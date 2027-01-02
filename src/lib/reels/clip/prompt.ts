import { NO_ON_SCREEN_TEXT_LINE } from "@/lib/video-gen/compose-omni-prompt";
import { multishotCapabilityFor } from "@/lib/nodes/multishot-models";
import type { Reel, ShotText } from "../schema";
import type { ClipModelId } from "./models";
import type { SheetGrid } from "./sheet-plan";

// The words a clip is made from. Pure. The shot forms are the ones renderPlan writes for the same
// shotFormat (multishot-plan.ts), without a canvas plan.
//
// Seedance's prompt follows its maker's prompt guide (D743): it says what each picture is for, marks
// a sound with <> and a spoken line with {}, says when nobody speaks, and says "no music" at the
// start and the end. Every other model's prompt is written as before: those marks are Seedance's own.
// A clip sent a storyboard sheet (D745) names it, states the real look first and what to keep out last,
// on every model: a drawing sent as a picture may otherwise be taken as the look.
// The idea's story sentence is not sent: it tells the idea, and may name what no shot shows.

/** The labelled parts of a shot, in the order they are written. The prompt's reader splits on the same names. */
export const SHOT_LABELS = ["Framing", "Movement", "Camera", "Light", "Product", "Sound"] as const;
/** What a shot on a voice reel says when it has no spoken line. The prompt's reader cuts on the same words. */
export const NOBODY_SPEAKS = "Nobody speaks.";
const NO_MUSIC_OPENING = "No background music or soundtrack at any point.";
const NO_TEXT_BUT_THE_LABEL = "No subtitles or on-screen text, apart from the product's own label.";
export const REAL_LOOK_OPENING = "Visual style: real, photographed live-action footage. Natural light, true skin texture, real materials.";
/** The rewrite's check looks for this line: a prompt that has it was sent a storyboard. */
export const KEEP_OUT_CLOSING = "Keep out of the footage: hand-drawn, sketch, line art, illustration, storyboard frames or panels, and panel borders.";

const sentence = (s: string): string => {
  const t = s.trim();
  return t && !/[.!?"”]$/.test(t) ? `${t}.` : t;
};

const names = (list: string[]): string =>
  list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;

/** Words set inside a mark: the marks themselves are never taken from the board's words, or they would close early. */
const inside = (s: string): string => s.replace(/[<>{}]/g, "").replace(/\s+/g, " ").trim();

/** Said beside the product's pictures when a sheet is sent: the sketches draw the label as empty
 *  shapes (so no drawn text reaches the footage), and a clip took a blank pack as the product's look. */
export const PRODUCT_NOT_BLANK = "The storyboard draws its label as empty shapes, with nothing written in it: in the footage it is never blank, and keeps the shape, the colours and the printed label of its pictures.";

/** What the storyboard sheet is, and what it is not to be used for. */
function sheetWords(name: string, { panels, across, down }: SheetGrid): string {
  const empty = across * down - panels;
  const blank = empty === 0 ? "" : empty === 1 ? " The last cell is empty." : ` The last ${empty} cells are empty.`;
  return `${name} is the storyboard of this reel: a grid of ${panels} line-drawn panels, ${across} across and ${down} down, read left to right and top to bottom, one panel for each shot in order. Use it only for the order of the shots and the rough framing of each. Where a panel and its shot's words disagree, follow the words.${blank}`;
}

function shotWords(t: ShotText, sound: Reel["sound"], marked: boolean): string {
  const labelled = (k: string, v: string) => (v.trim() ? `${k}: ${v.trim()}` : "");
  const value = { Framing: t.framing, Movement: t.movement, Camera: t.camera, Light: t.light, Product: t.product, Sound: t.sound };
  const rows = marked ? SHOT_LABELS.filter((k) => k !== "Sound") : SHOT_LABELS;
  const parts = [t.begins, t.happens, ...rows.map((k) => labelled(k, value[k]))].map(sentence).filter(Boolean);
  if (!marked) {
    if (sound === "voice" && t.line.trim()) parts.push(`${t.speaker} says: "${t.line.trim()}"`);
    return parts.join(" ");
  }
  const heard = inside(t.sound).replace(/\.$/, "");
  if (heard) parts.push(`Sound: <${heard}>`);
  const line = inside(t.line);
  if (sound === "voice") parts.push(line ? `${t.speaker} says: {${line}}` : NOBODY_SPEAKS);
  return parts.join(" ");
}

export function clipPrompt(args: {
  modelId: ClipModelId; reel: Pick<Reel, "productName" | "place" | "sound" | "shots">; pictureCount: number; avatarIndex: number | null;
  /** The storyboard sheet sent ahead of the product's pictures, when one is. */
  sheet?: SheetGrid | null;
}): string {
  const { modelId, reel, pictureCount, avatarIndex, sheet = null } = args;
  const format = multishotCapabilityFor(modelId).shotFormat;
  const seedance = format === "bare-timecode";
  const name = (i: number) => (seedance ? `@Image ${i + 1}` : `Image ${i + 1}`);
  // The sheet is the first picture, so the product's are named after it. avatarIndex already counts it.
  const first = sheet ? 1 : 0;
  const product = names(Array.from({ length: pictureCount }, (_, i) => name(first + i)));

  const real = sheet ? ` ${PRODUCT_NOT_BLANK}` : "";
  const lines: string[] = [];
  if (sheet) lines.push(REAL_LOOK_OPENING);
  if (seedance) lines.push(NO_MUSIC_OPENING);
  if (sheet) lines.push(sheetWords(name(0), sheet));
  if (seedance) {
    // Several pictures of a product are read as several products unless told otherwise.
    if (pictureCount > 1) lines.push(`${product} are pictures of one and the same product, ${reel.productName}. Keep it exactly as pictured, and show only one of it.${real}`);
    if (pictureCount === 1) lines.push(`${product} shows the product, ${reel.productName}. Keep it exactly as pictured, and show only one of it.${real}`);
    // The avatar's picture is for who the person is and what they wear. Where they are is the shots' to say.
    if (avatarIndex !== null) lines.push(`${name(avatarIndex)} shows the person on screen. Use the face, the hair and the clothes, not the background. The person wears these clothes in every shot, unless a shot's words name other clothes. Keep this person the same in every shot.`);
  } else {
    if (pictureCount > 0) lines.push(`${product} show the product, ${reel.productName}. Keep it exactly as pictured.${real}`);
    if (avatarIndex !== null) lines.push(`${name(avatarIndex)} is the person on screen. Keep this person the same in every shot.`);
  }
  if (reel.place.trim()) lines.push(`Setting: ${reel.place.trim()}.`);

  let at = 0;
  reel.shots.forEach((s, i) => {
    const from = at;
    at += s.text.seconds;
    const words = shotWords(s.text, reel.sound, seedance);
    lines.push(format === "wan-shot" ? `Shot ${i + 1} [${from}–${at} s] ${words}` : `${from}-${at}s: ${words}`);
  });

  // A voice reel's shots carry spoken lines, so the sound line allows them.
  lines.push(seedance ? NO_TEXT_BUT_THE_LABEL : NO_ON_SCREEN_TEXT_LINE, reel.sound === "voice" ? "Natural sound and the spoken lines only. No music." : "Natural sound only. No music.");
  if (sheet) lines.push(KEEP_OUT_CLOSING);
  return lines.join("\n");
}
