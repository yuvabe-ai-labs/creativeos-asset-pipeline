import { describe, it, expect } from "vitest";
import reel01 from "@/lib/scripts/fixtures/reel-01.json";
import { REEL_07_PASTE } from "@/lib/scripts/fixtures/reel-07-paste";
import { REEL_07_IMPORT } from "@/lib/scripts/fixtures/reel-07-import";
import { scriptDocSchema } from "@/lib/scripts/schema";
import { parseScriptType } from "@/lib/scripts/script-types";
import { scriptCopilotPrompt } from "@/prompts/script-copilot";
import { toScriptDoc } from "../draft";
import { fieldLabel, parseFieldPath, readField, writeField } from "../fields";
import { formatFor, SCRIPT_FORMATS } from "../formats";
import { settleGuesses } from "../guesses";
import { buildImport } from "../import";
import type { DraftOutput, ImportOutput } from "../output";

// D623 — a script's type (Founder-led first) and its lead's manner.

const doc = scriptDocSchema.parse(reel01);
const notes = { brief: "", confirmations: [] };
const lead = doc.cast.find((c) => c.isLead)!;

describe("the script type on the script", () => {
  it("reads as none on a script stored before it, and a manner as absent", () => {
    expect(doc.scriptType).toBeNull();
    expect(lead.manner).toBeUndefined();
  });

  it("is written by label or id through the scriptType path, and cleared by an empty value", () => {
    const t = parseFieldPath("scriptType")!;
    const set = writeField(doc, notes, t, "Founder-led");
    if ("error" in set) throw new Error(set.error);
    expect(set.doc!.scriptType).toBe("founder-led");
    expect(readField(set.doc, notes, t)).toBe("Founder-led");
    const cleared = writeField(set.doc, notes, t, "");
    if ("error" in cleared) throw new Error(cleared.error);
    expect(cleared.doc!.scriptType).toBeNull();
    expect(readField(cleared.doc, notes, t)).toBe("");
    expect(fieldLabel(doc, t)).toBe("Script type");
  });

  it("refuses a type the app does not know", () => {
    expect(writeField(doc, notes, parseFieldPath("scriptType")!, "Podcast")).toEqual({ error: "\"Podcast\" isn't a script type." });
    expect(parseScriptType("FOUNDER-LED")).toBe("founder-led");
    expect(parseScriptType("ugc")).toBeNull();
  });

  it("gives every cast member a manner path, read as empty until written", () => {
    const t = parseFieldPath(`cast.${lead.id}.manner`)!;
    expect(readField(doc, notes, t)).toBe("");
    const out = writeField(doc, notes, t, "Seated, calm, small hand gestures.");
    if ("error" in out) throw new Error(out.error);
    expect(out.doc!.cast.find((c) => c.isLead)!.manner).toBe("Seated, calm, small hand gestures.");
    expect(fieldLabel(doc, t)).toBe(`${lead.name}'s manner`);
  });
});

describe("the format menu sets the type", () => {
  it("gives Founder-led its type and UGC none", () => {
    expect(formatFor("founder led")?.scriptType).toBe("founder-led");
    expect(SCRIPT_FORMATS.find((f) => f.name === "UGC")?.scriptType).toBeNull();
  });
});

const draft = (manner: string): DraftOutput => ({
  header: { title: "T", format: "Founder-led", region: "", postDate: "", theme: "", aspect: "9:16", targetLength: "30s", production: "" },
  context: { purpose: "", settingAndCamera: "", disclaimers: "None apply.", watchOuts: ["w"] },
  cast: [{ key: "j", name: "Jay", description: "50s, the brand's founder.", manner, avatarId: null, isLead: true }],
  shots: [{ beat: "HOOK", lengthSeconds: 4, visual: "Jay at the counter.", vo: "Hello.", onScreenText: "", onScreen: ["j"], products: [], location: "" }],
  products: [], locations: [], summary: "", suggestions: [], answers: [],
});

describe("toScriptDoc (D623)", () => {
  it("keeps the type it is given and the lead's manner", () => {
    const d = toScriptDoc(draft("Standing, warm, open hands."), { reelNumber: 1, avatarIds: new Set(), scriptType: "founder-led" });
    expect(d.scriptType).toBe("founder-led");
    expect(d.cast[0].manner).toBe("Standing, warm, open hands.");
  });

  it("leaves the type none and stores no empty manner", () => {
    const d = toScriptDoc(draft(" "), { reelNumber: 1, avatarIds: new Set() });
    expect(d.scriptType).toBeNull();
    expect(d.cast[0]).not.toHaveProperty("manner");
  });
});

const opts: Parameters<typeof buildImport>[1] = { paste: REEL_07_PASTE, reelNumber: 7, takenReel: null, avatars: [] };
const imported = (raw: ImportOutput) => {
  const r = buildImport(raw, opts);
  if ("error" in r) throw new Error(r.error);
  return r;
};

describe("buildImport (D623)", () => {
  it("sets a type it read from the shots, and asks about it as a guess tied to the type", () => {
    const r = imported({ ...REEL_07_IMPORT, scriptType: "founder-led", guessed: { ...REEL_07_IMPORT.guessed, scriptType: true } });
    expect(r.doc.scriptType).toBe("founder-led");
    const guess = r.notes.confirmations.find((c) => c.paths?.includes("scriptType"));
    expect(guess?.text).toContain("founder-led");
    expect(r.reply).toContain("Is this a founder-led reel?");
    // Clearing the type settles the guess.
    const out = writeField(r.doc, r.notes, parseFieldPath("scriptType")!, "");
    if ("error" in out) throw new Error(out.error);
    expect(settleGuesses(r.doc, out.doc!, r.notes).confirmations.find((c) => c.id === guess!.id)?.confirmed).toBe(true);
  });

  it("asks nothing when the paste names the type itself, and sets none for 'none'", () => {
    const named = imported({ ...REEL_07_IMPORT, scriptType: "founder-led", guessed: { ...REEL_07_IMPORT.guessed, scriptType: false } });
    expect(named.doc.scriptType).toBe("founder-led");
    expect(named.notes.confirmations.some((c) => c.paths?.includes("scriptType"))).toBe(false);
    expect(imported(REEL_07_IMPORT).doc.scriptType).toBeNull();
  });
});

describe("the copilot's prompt (D623)", () => {
  it("gives the draft and the edits the Founder-led rules, and the import the type to read", () => {
    const { draft: d, edit, import: imp } = scriptCopilotPrompt.tasks;
    for (const task of [d, edit]) {
      expect(task).toContain("One set for the lead's speaking shots");
      expect(task).toContain("about 0.45 seconds a word");
      expect(task).toContain("plain cuts");
    }
    expect(d).toContain("manner: for the lead of a Founder-led reel");
    expect(edit).toContain("cast.<id>.<name|description|manner>, scriptType");
    expect(imp).toContain("guessed.scriptType is true");
    expect(scriptCopilotPrompt.version).toBe(15);
  });
});
