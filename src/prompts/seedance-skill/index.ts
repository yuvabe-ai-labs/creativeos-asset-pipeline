import { SKILL_LINES } from "./text";

// D744 — Seedance's own prompt skill (sd25-pe), given to the model that rewrites a reel clip's
// prompt. SKILL.md here is a copy of the published file; text.ts is generated from it.

/** Kept with each clip, so a clip can be traced to the text that wrote its prompt. */
export const SEEDANCE_SKILL_VERSION = "sd25-pe 0.1.1";

const SELF_UPDATE = "## Self-update before triggering";
const AFTER_SELF_UPDATE = "## Purpose";

/**
 * The skill file as a model is given it: word for word, less the section that tells the reader to
 * update the skill by running a command. Nothing can be run here, and with it in, a model opens
 * its answer with a note about the update.
 */
export function skillForModel(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const from = lines.indexOf(SELF_UPDATE);
  const to = lines.indexOf(AFTER_SELF_UPDATE);
  if (from < 0 || to < from) return lines.join("\n");
  return [...lines.slice(0, from), ...lines.slice(to)].join("\n");
}

export const SEEDANCE_SKILL: string = SKILL_LINES.join("\n");
