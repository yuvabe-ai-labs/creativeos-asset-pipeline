// The line an empty canvas thread starts with (spec §7). Shown, not stored, until the first turn.

const CAN_DO = "Ask me to change a shot's action or a prompt, add or connect nodes, split the script into shots, or start an image for a shot.";

/** For a canvas made from a script, the line names the script and links to it. */
export function canvasOpening(script: { id: string; title: string } | null, clientSlug: string): string {
  if (!script) return CAN_DO;
  return `This canvas was made from [“${script.title}”](/clients/${clientSlug}/scripts/${script.id}). ${CAN_DO}`;
}

/** The opening split around its link to the script, for the panel to draw the link. Only a link
 *  within the app is drawn as one; anything else stays text. */
export function openingParts(line: string): { before: string; link: { label: string; href: string } | null; after: string } {
  const m = /\[([^\]]+)\]\((\/[^)\s]*)\)/.exec(line);
  if (!m) return { before: line, link: null, after: "" };
  return { before: line.slice(0, m.index), link: { label: m[1], href: m[2] }, after: line.slice(m.index + m[0].length) };
}
