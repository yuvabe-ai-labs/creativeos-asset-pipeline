// D623 — a script's type: the kind of reel it is, when that changes how its shots are written and
// generated. Founder-led is the first; each type researched from production is added here, with
// its script rules (src/prompts/script-copilot.ts) and its writer layer (src/prompts/reel-type-layers.ts).

export const SCRIPT_TYPES = ["founder-led"] as const;
export type ScriptType = (typeof SCRIPT_TYPES)[number];

export const SCRIPT_TYPE_LABEL: Record<ScriptType, string> = {
  "founder-led": "Founder-led",
};

/** A typed or chosen value read as a type: its id or its label, any case; "" or anything else is none. */
export function parseScriptType(value: string): ScriptType | null {
  const v = value.trim().toLowerCase();
  return SCRIPT_TYPES.find((t) => t === v || SCRIPT_TYPE_LABEL[t].toLowerCase() === v) ?? null;
}
