// D483 — what an edit sends. Kling 4.0 and HappyWan have their own names for the inputs (D651, below).
// Omni's edit task: Google's Omni guide (checked 2026-11-10): reference images
// are supported for video editing; control strings such as `<IMAGE_REF_0>` are deprecated and
// unsupported in future models, so each image is described in plain words; simple prompts work
// best, ending with "Keep everything else the same".
import { mentionDialect } from "@/lib/nodes/prompt-token-dialect";
import { HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID, KLING_4_MODEL_ID } from "@/lib/ai-models/model-ids";

const KEEP_LINE = "Keep everything else the same.";

// D651 — how a model names the take and the attached images, per fal's edit schemas (read
// 2026-12-17). Kling 4.0: "Reference the source video as @Video1", images "@Image1, @Image2".
// HappyWan: the take "is Video 1 in the prompt", "Image 1 is the first URL".
type InputNames = { video: string; image: (n: number) => string };
const KLING_NAMES: InputNames = { video: "@Video1", image: (n) => `@Image${n}` };
const HAPPY_WAN_NAMES: InputNames = { video: "Video 1", image: (n) => `Image ${n}` };
const INPUT_NAMES: Record<string, InputNames> = {
  [KLING_4_MODEL_ID]: KLING_NAMES,
  [HAPPY_WAN_MODEL_ID]: HAPPY_WAN_NAMES,
  [HAPPY_WAN_PRIME_MODEL_ID]: HAPPY_WAN_NAMES,
};

export type EditReference = { id: string; label: string };

/** The connected images an instruction @-mentions, in the order they appear, without repeats. */
export function mentionedImageIds(instruction: string): string[] {
  const ids = mentionDialect()
    .parse(instruction)
    .flatMap((s) => (s.kind === "mention" ? [s.id] : []));
  return [...new Set(ids)];
}

/** The instruction with each @-mention as a name and its image: "the pack (reference image 2)", or the model's own name for it. */
export function plainInstruction(
  instruction: string,
  references: EditReference[],
  imageName: (n: number) => string = (n) => `reference image ${n}`,
): string {
  const at = new Map(references.map((r, i) => [r.id, i]));
  return mentionDialect()
    .parse(instruction)
    .map((s) => {
      if (s.kind === "text") return s.text;
      const i = at.get(s.id);
      return i === undefined ? references.find((r) => r.id === s.id)?.label ?? s.label : `${references[i].label} (${imageName(i + 1)})`;
    })
    .join("")
    .trim();
}

/** The instruction for display: mentions as their names, no ids. */
export function instructionForDisplay(instruction: string): string {
  return mentionDialect()
    .parse(instruction)
    .map((s) => (s.kind === "text" ? s.text : s.label.replace(/^[^:]+:\s*/, "")))
    .join("")
    .trim();
}

export function composeVideoEditPrompt(a: { instruction: string; references: EditReference[]; modelId?: string }): string {
  const names = a.modelId ? INPUT_NAMES[a.modelId] : undefined;
  if (names) {
    return [
      `Edit ${names.video}: ${plainInstruction(a.instruction, a.references, names.image)}`,
      ...(a.references.length > 0 ? [a.references.map((r, i) => `${names.image(i + 1)} shows ${r.label}.`).join(" ")] : []),
      `Keep everything else in ${names.video} the same.`,
    ].join("\n\n");
  }
  const parts = [plainInstruction(a.instruction, a.references)];
  if (a.references.length > 0) {
    parts.push(`Reference images, in the order attached: ${a.references.map((r, i) => `${i + 1}. ${r.label}.`).join(" ")}`);
  }
  parts.push(KEEP_LINE);
  return parts.join("\n\n");
}
