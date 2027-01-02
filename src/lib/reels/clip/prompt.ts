import { NO_ON_SCREEN_TEXT_LINE } from "@/lib/video-gen/compose-omni-prompt";
import { multishotCapabilityFor } from "@/lib/nodes/multishot-models";
import type { Reel, ShotText } from "../schema";
import type { ClipModelId } from "./models";

// The words a clip is made from. Pure. The shot forms are the ones renderPlan writes for the same
// shotFormat (multishot-plan.ts), without a canvas plan.
//
// Seedance's prompt follows its maker's prompt guide (D743): it says what each picture is for, marks
// a sound with <> and a spoken line with {}, says when nobody speaks, and says "no music" at the
// start and the end. Every other model's prompt is written as before: those marks are Seedance's own.
// The idea's story sentence is not sent: it tells the idea, and may name what no shot shows.

/** The labelled parts of a shot, in the order they are written. The prompt's reader splits on the same names. */
export const SHOT_LABELS = ["Framing", "Movement", "Camera", "Light", "Product", "Sound"] as const;
/** What a shot on a voice reel says when it has no spoken line. The prompt's reader cuts on the same words. */
export const NOBODY_SPEAKS = "Nobody speaks.";
const NO_MUSIC_OPENING = "No background music or soundtrack at any point.";
const NO_TEXT_BUT_THE_LABEL = "No subtitles or on-screen text, apart from the product's own label.";

const sentence = (s: string): string => {
  const t = s.trim();
  return t && !/[.!?"”]$/.test(t) ? `${t}.` : t;
};

const names = (list: string[]): string =>
  list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;

/** Words set inside a mark: the marks themselves are never taken from the board's words, or they would close early. */
const inside = (s: string): string => s.replace(/[<>{}]/g, "").replace(/\s+/g, " ").trim();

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
}): string {
  const { modelId, reel, pictureCount, avatarIndex } = args;
  const format = multishotCapabilityFor(modelId).shotFormat;
  const seedance = format === "bare-timecode";
  const name = (i: number) => (seedance ? `@Image ${i + 1}` : `Image ${i + 1}`);
  const product = names(Array.from({ length: pictureCount }, (_, i) => name(i)));

  const lines: string[] = [];
  if (seedance) {
    lines.push(NO_MUSIC_OPENING);
    // Several pictures of a product are read as several products unless told otherwise.
    if (pictureCount > 1) lines.push(`${product} are pictures of one and the same product, ${reel.productName}. Keep it exactly as pictured, and show only one of it.`);
    if (pictureCount === 1) lines.push(`${product} shows the product, ${reel.productName}. Keep it exactly as pictured, and show only one of it.`);
    // The avatar's picture is for who the person is. What they wear and where they are is the shots' to say.
    if (avatarIndex !== null) lines.push(`${name(avatarIndex)} shows the person on screen. Use the face and hair only, not the clothes or the background. Keep this person the same in every shot.`);
  } else {
    if (pictureCount > 0) lines.push(`${product} show the product, ${reel.productName}. Keep it exactly as pictured.`);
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
  return lines.join("\n");
}
