import { AVATAR_FRAMING_CLAUSE, AVATAR_STYLES } from "@/lib/avatars/constants";
import { buildAvatarFrontPrompt } from "@/lib/avatars/generation";
import type { Reel } from "../schema";

// The words a reel's avatar is made from. Pure, and read on the board too: the box under the avatar
// shows the description that was used, so a person can change it and create the avatar again.

const STYLE = AVATAR_STYLES[0];
/** Said after every description, whatever a person writes in the box. */
const DRESSED = "Fully dressed, shoulders, chest and stomach covered.";
/** What a reel avatar's prompt ends with after its description: never the person's own words. The
 *  second is how prompts ended before the dressed line was added; both are cut when reading one back. */
const PROMPT_TAILS = [` ${DRESSED} ${STYLE.phrase} ${AVATAR_FRAMING_CLAUSE}`, ` ${STYLE.phrase} ${AVATAR_FRAMING_CLAUSE}`];

const whoOf = (angle: Reel["angle"]) => angle.find((a) => a.key === "who")?.value.trim() ?? "";
const count = (text: string, words: RegExp) => text.match(words)?.length ?? 0;

const FEMALE = /\b(she|her|hers|herself|woman|women|girl|girls|mother|mom|mum|lady|female)\b/gi;
const MALE = /\b(he|his|him|himself|man|men|boy|boys|father|dad|guy|male)\b/gi;
/** An ethnicity or nationality named in who the reel is for. Without one the avatar is Indian. */
const ETHNICITY = /\b(south asian|east asian|southeast asian|middle eastern|korean|japanese|chinese|thai|vietnamese|filipino|indonesian|arab|african|black|white|caucasian|european|american|latina|latino|hispanic|pakistani|bangladeshi|sri lankan|nepali)\b/i;

type Gender = "woman" | "man" | null;

/** Whether the reel's words speak of a woman or a man: "She smiles", "a busy mother". Null when they
 *  speak of neither, or of both equally. */
function genderOf(reel: Pick<Reel, "angle" | "shots">): Gender {
  const text = [whoOf(reel.angle), ...reel.shots.flatMap((s) => [s.text.happens, s.text.movement, s.text.speaker])].join(" ");
  const women = count(text, FEMALE);
  const men = count(text, MALE);
  return women > men ? "woman" : men > women ? "man" : null;
}

/** An age named in who the reel is for ("women in their 30s", "teens"); late twenties without one. */
function ageOf(who: string, their: string): string {
  const decade = who.match(/\b([2-7]0)s\b/);
  if (decade) return `in ${their} ${decade[1]}s`;
  if (/\bteen/i.test(who)) return `in ${their} late teens`;
  return `in ${their} late twenties`;
}

/** The reel's person, described as an avatar is in the Avatars studio: who they are and how they
 *  look, in a few plain sentences a person can change. Indian unless who the reel is for names
 *  another ethnicity; a woman or a man when the reel's words say so. What the reel is about (the
 *  product, a skin concern, what happens in its shots) is never part of it: sent to the picture
 *  model, "People with dry skin" came back as a man with no shirt. */
export function reelPersonDescription(reel: Pick<Reel, "angle" | "shots">): string {
  const who = whoOf(reel.angle);
  const gender = genderOf(reel);
  const their = gender === "woman" ? "her" : gender === "man" ? "his" : "their";
  const named = who.match(ETHNICITY)?.[0];
  const ethnicity = named ? named.replace(/\b\w/g, (c) => c.toUpperCase()) : "Indian";
  const article = /^[aeiou]/i.test(ethnicity) ? "An" : "A";
  return [
    `${article} ${ethnicity} ${gender ?? "person"} ${ageOf(who, their)}, with a friendly, natural look.`,
    gender === "man" ? "Short, neat dark hair, clean-shaven." : gender === "woman" ? "Dark hair worn simply, minimal make-up." : "Dark hair worn simply.",
    "Healthy, clear skin.",
    "Wearing a plain everyday top with sleeves, in a soft neutral colour.",
  ].join(" ");
}

/** The whole prompt for a description: the Avatars studio's own builder, style and framing. */
export function reelAvatarPromptFor(description: string): string {
  return buildAvatarFrontPrompt({ description: `${description.trim()} ${DRESSED}`, attributes: {}, styleId: STYLE.id });
}

export function reelAvatarPrompt(reel: Pick<Reel, "angle" | "shots">): string {
  return reelAvatarPromptFor(reelPersonDescription(reel));
}

/** The description a reel avatar's picture was made from, read back from its stored prompt. A prompt
 *  that does not end the way a reel avatar's does is given whole. */
export function descriptionOfReelAvatarPrompt(prompt: string): string {
  const tail = PROMPT_TAILS.find((t) => prompt.endsWith(t));
  return (tail ? prompt.slice(0, -tail.length) : prompt).trim();
}
