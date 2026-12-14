// D623 — a script's type: the kind of reel it is, when that changes how its shots are written and
// generated. Founder-led is the first; each type researched from production is added here, with
// its script rules (src/prompts/script-copilot.ts) and its writer layer (src/prompts/reel-type-layers.ts).

export const SCRIPT_TYPES = ["founder-led"] as const;
export type ScriptType = (typeof SCRIPT_TYPES)[number];

export const SCRIPT_TYPE_LABEL: Record<ScriptType, string> = {
  "founder-led": "Founder-led",
};

/** D643 — founder-led reels are off until they are ready: set this to true to turn them on. Off, no
 *  script becomes founder-led, the copilot and the multishot writer get none of its rules, and a
 *  script already typed reads as untyped. */
export const FOUNDER_LED_ENABLED = false;

export function founderLedEnabled(): boolean {
  return FOUNDER_LED_ENABLED;
}

/** A script's type as the app acts on it: none while its switch is off. */
export function liveScriptType(type: ScriptType | null | undefined): ScriptType | null {
  return type && founderLedEnabled() ? type : null;
}

/** A typed or chosen value read as a type: its id or its label, any case; "" or anything else is none. */
export function parseScriptType(value: string): ScriptType | null {
  const v = value.trim().toLowerCase();
  return SCRIPT_TYPES.find((t) => t === v || SCRIPT_TYPE_LABEL[t].toLowerCase() === v) ?? null;
}
