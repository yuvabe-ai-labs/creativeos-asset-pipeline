// The line an empty canvas thread starts with (spec §7). Shown, not stored, until the first turn.

const CAN_DO = "Ask me to change a shot's action or a prompt, add or connect nodes, split the script into shots, or start an image for a shot.";

/** For a canvas made from a script, the line names the script and links to it. */
export function canvasOpening(script: { id: string; title: string } | null, clientSlug: string): string {
  if (!script) return CAN_DO;
  return `This canvas was made from [“${script.title}”](/clients/${clientSlug}/scripts/${script.id}). ${CAN_DO}`;
}
