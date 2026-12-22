import { NO_ON_SCREEN_TEXT_LINE } from "@/lib/video-gen/compose-omni-prompt";
import { multishotCapabilityFor } from "@/lib/nodes/multishot-models";
import type { Reel, ShotText } from "../schema";
import type { ClipModelId } from "./models";

// The words a clip is made from. Pure. The shot forms are the ones renderPlan writes for the same
// shotFormat (multishot-plan.ts), without a canvas plan.

const sentence = (s: string): string => {
  const t = s.trim();
  return t && !/[.!?"”]$/.test(t) ? `${t}.` : t;
};

const names = (list: string[]): string =>
  list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;

function shotWords(t: ShotText, sound: Reel["sound"]): string {
  const labelled = (k: string, v: string) => (v.trim() ? `${k}: ${v.trim()}` : "");
  const parts = [t.begins, t.happens, labelled("Framing", t.framing), labelled("Movement", t.movement), labelled("Camera", t.camera),
    labelled("Light", t.light), labelled("Product", t.product), labelled("Sound", t.sound)].map(sentence).filter(Boolean);
  if (sound === "voice" && t.line.trim()) parts.push(`${t.speaker} says: "${t.line.trim()}"`);
  return parts.join(" ");
}

export function clipPrompt(args: {
  modelId: ClipModelId; reel: Pick<Reel, "productName" | "place" | "sound" | "shots">; pictureCount: number; avatarIndex: number | null;
}): string {
  const { modelId, reel, pictureCount, avatarIndex } = args;
  const format = multishotCapabilityFor(modelId).shotFormat;
  const name = (i: number) => (format === "bare-timecode" ? `@Image ${i + 1}` : `Image ${i + 1}`);

  const lines: string[] = [];
  if (pictureCount > 0) {
    lines.push(`${names(Array.from({ length: pictureCount }, (_, i) => name(i)))} show the product, ${reel.productName}. Keep it exactly as pictured.`);
  }
  if (avatarIndex !== null) lines.push(`${name(avatarIndex)} is the person on screen. Keep this person the same in every shot.`);
  if (reel.place.trim()) lines.push(`Setting: ${reel.place.trim()}.`);

  let at = 0;
  reel.shots.forEach((s, i) => {
    const from = at;
    at += s.text.seconds;
    const words = shotWords(s.text, reel.sound);
    lines.push(format === "wan-shot" ? `Shot ${i + 1} [${from}–${at} s] ${words}` : `${from}-${at}s: ${words}`);
  });

  // A voice reel's shots carry spoken lines, so the sound line allows them.
  lines.push(NO_ON_SCREEN_TEXT_LINE, reel.sound === "voice" ? "Natural sound and the spoken lines only. No music." : "Natural sound only. No music.");
  return lines.join("\n");
}
