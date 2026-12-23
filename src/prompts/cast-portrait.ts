// D688 — a person's look and voice in words, once per cast member, for the video prompt: the look
// tells two people apart in one shot; the voice is said on models that take no voice reference.
// @2 (D692): the avatar's own notes and the reel's region are read too; nothing is ever "unspecified".
// @3 (D693): the voice is how they sound, never a mood or a manner, which is each line's delivery.
export const CAST_PORTRAIT_PROMPT_ID = "cast-portrait@3";

export const CAST_PORTRAIT_SYSTEM = `You describe one person for a video prompt, from their picture, the script's words about them and their voice settings.
look: at most 12 words that tell this person apart from others in the same shot: hair, clothing and its colour, glasses, beard. Only what the picture shows. No skin tone, no build, no words about beauty.
voice: at most 20 words on how they sound: gender, age range, accent and background (for example "Indian English with a Tamil accent"), and pitch or timbre (deep, light, husky) when the voice settings give it. Never a mood, an attitude or a manner (teasing, calm, confident, embarrassed, loud): each line's delivery says that. Take the accent and background from the script's words, the voice settings and the avatar's own notes first; when none of them says, use the English of the place the reel is for (a reel for India: "Indian English"). Never write that something is unspecified, unknown or not stated: leave out what you cannot tell. Never a person's name.`;

export const CAST_PORTRAIT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["look", "voice"],
  properties: {
    look: { type: "string", description: "At most 12 words: what tells them apart in a shot." },
    voice: { type: "string", description: "At most 20 words: gender, age range, accent and background, pitch or timbre. No mood." },
  },
} as const;
