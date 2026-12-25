import { AVATAR_FRAMING_CLAUSE, AVATAR_STYLES } from "@/lib/avatars/constants";
import { buildAvatarFrontPrompt } from "@/lib/avatars/generation";
import type { Reel } from "../schema";

// The words a reel's avatar is made from. Pure, and read on the board too: the box under the avatar
// shows the description that was used, so a person can change it and create the avatar again.

/** How many shots the picture model reads to tell who the person is. */
const SHOTS_READ = 6;
const STYLE = AVATAR_STYLES[0];
/** What every reel avatar's prompt ends with: the style and the framing, never the person's own words. */
const PROMPT_TAIL = ` ${STYLE.phrase} ${AVATAR_FRAMING_CLAUSE}`;

const whoOf = (angle: Reel["angle"]) => angle.find((a) => a.key === "who")?.value.trim() ?? "";

/** The person of this reel, described for a portrait. The "who" answer is an audience ("People with
 *  dry skin"), not a look: sent alone it gave a person of any gender, undressed to show the skin. So
 *  it goes in as who the reel is for, the shots say who the person is (their gender and age come
 *  from "She smiles"), and the clothes are always stated. */
export function reelPersonDescription(reel: Pick<Reel, "angle" | "place" | "shots">): string {
  const who = whoOf(reel.angle);
  const seen = reel.shots.slice(0, SHOTS_READ)
    .map((s) => [s.text.happens, s.text.movement].map((t) => t.trim().replace(/\.+$/, "")).filter(Boolean).join(". "))
    .filter(Boolean);
  return [
    // Indian unless something says otherwise: who the reel is for, its shots, or the person, who can
    // change these words in the box.
    "A portrait of the one person who appears in a short product reel. The person is Indian, unless what follows names another ethnicity.",
    who ? `The reel is for: ${who}. This person is an ordinary, healthy-looking one of them.` : `The reel is set in: ${reel.place}.`,
    seen.length
      ? `What this person does in the reel, to tell their gender and age from (draw none of it): ${seen.join("; ")}.`
      : "",
    "Fully dressed in plain everyday clothes, a simple top with sleeves, shoulders, chest and stomach covered.",
    "No product, no skin condition shown.",
  ].filter(Boolean).join(" ");
}

/** The whole prompt for a description: the Avatars studio's own builder, style and framing. */
export function reelAvatarPromptFor(description: string): string {
  return buildAvatarFrontPrompt({ description, attributes: {}, styleId: STYLE.id });
}

export function reelAvatarPrompt(reel: Pick<Reel, "angle" | "place" | "shots">): string {
  return reelAvatarPromptFor(reelPersonDescription(reel));
}

/** The description a reel avatar's picture was made from, read back from its stored prompt. A prompt
 *  that does not end the way a reel avatar's does is given whole. */
export function descriptionOfReelAvatarPrompt(prompt: string): string {
  return prompt.endsWith(PROMPT_TAIL) ? prompt.slice(0, -PROMPT_TAIL.length).trim() : prompt.trim();
}
