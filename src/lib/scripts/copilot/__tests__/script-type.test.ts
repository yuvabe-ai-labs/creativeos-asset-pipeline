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
import type { DraftOutput, EditOp, ImportOutput } from "../output";
import { applyOps } from "../ops";
import { fillToFinal, targetRange } from "../fill-to-final";
import { fitSpeakingLengths, speakingSeconds } from "../speaking-length";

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
  context: { purpose: "", settingAndCamera: "", disclaimers: "None apply.", watchOuts: ["w"], howItsMade: "" },
  cast: [{ key: "j", name: "Jay", description: "50s, the brand's founder.", manner, avatarId: null, isLead: true }],
  shots: [{ beat: "HOOK", lengthSeconds: 4, visual: "Jay at the counter.", vo: "Hello.", onScreenText: "", onScreen: ["j"], voSpeaker: "", products: [], location: "" }],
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
      expect(task).toContain("about 0.4 seconds a word");
      expect(task).toContain("plain cuts");
    }
    expect(d).toContain("manner: for the lead of a Founder-led reel");
    expect(edit).toContain("cast.<id>.<name|description|manner|look|voice>, scriptType");
    expect(imp).toContain("guessed.scriptType is true");
    expect(scriptCopilotPrompt.version).toBe(17);
  });
});

// Found on Reel 41 (dev): the rework's shots lost the locations it added, one placeholder was listed
// twice and others not at all, and an outro of 15 words got 5 s.

const op = (o: Partial<EditOp> & Pick<EditOp, "op">): EditOp => ({
  path: null, value: null, shotId: null, afterShotId: null, shot: null, second: null, list: null,
  cast: null, itemId: null, product: null, location: null, ...o,
});
const fields = (location: string, vo = "Hi.") => ({ beat: "HOOK", lengthSeconds: 3, visual: "v", vo, onScreenText: "", onScreen: [lead.id], voSpeaker: "", products: [], location });

describe("an edit's shots and the locations it adds (D623)", () => {
  it("keeps a location a shot names before the operation that adds it, by name or by the id its name makes", () => {
    const s1 = doc.shots[0].id;
    const s2 = doc.shots[1].id;
    const r = applyOps(doc, notes, [
      op({ op: "update_shot", shotId: s1, shot: fields("Bright studio") }),
      op({ op: "update_shot", shotId: s2, shot: fields("bright_studio") }),
      op({ op: "add_location", location: { locationId: null, name: "Bright studio", description: "A studio." } }),
    ], { newShotId: () => "sx", avatarIds: new Set() });
    if (!r.ok) throw new Error(r.error);
    const id = r.doc.locations.find((l) => l.name === "Bright studio")!.id;
    expect(r.doc.shots[0].location).toBe(id);
    expect(r.doc.shots[1].location).toBe(id);
  });
});

describe("placeholders (D623)", () => {
  it("lists every placeholder in a shot once, in one item", () => {
    const line = "Customers like [Name 1], [Name 2] and [Name 3] said so.";
    const d = { ...doc, shots: doc.shots.map((s, i) => (i === 0 ? { ...s, vo: line, onScreenText: line } : s)) };
    const items = fillToFinal(d, notes).filter((o) => o.id.startsWith(`placeholder.shots.${d.shots[0].id}`));
    expect(items).toHaveLength(1);
    expect(items[0].question).toContain("[Name 1], [Name 2] and [Name 3]");
    expect(items[0].id).toBe(`placeholder.shots.${d.shots[0].id}.vo`);
  });
});

describe("speaking lengths (D623)", () => {
  const founder = { ...doc, scriptType: "founder-led" as const };
  const words = (n: number) => Array.from({ length: n }, () => "word").join(" ");
  it("raises a Founder-led speaking shot to fit its words, up to 10 s, and never lowers one", () => {
    expect(speakingSeconds(words(6))).toBe(5); // D625: a 6-word line was cut off in 4 s
    expect(speakingSeconds(words(15))).toBe(8);
    expect(speakingSeconds(words(40))).toBe(10);
    const d = { ...founder, shots: founder.shots.map((s, i) => (i === 0 ? { ...s, onScreen: [lead.id], vo: words(15), lengthSeconds: 5 } : i === 1 ? { ...s, onScreen: [lead.id], vo: words(5), lengthSeconds: 8 } : s)) };
    const out = fitSpeakingLengths(d);
    expect(out.shots[0].lengthSeconds).toBe(8);
    expect(out.shots[1].lengthSeconds).toBe(8);
  });
  it("fits every shot with a line, b-roll and any script type included (D642), and leaves shots outside `only`", () => {
    const d = { ...founder, shots: founder.shots.map((s, i) => (i === 0 ? { ...s, onScreen: [], vo: words(15), lengthSeconds: 2 } : i === 1 ? { ...s, onScreen: [lead.id], vo: words(15), lengthSeconds: 2 } : s)) };
    expect(fitSpeakingLengths(d).shots[0].lengthSeconds).toBe(8);
    expect(fitSpeakingLengths(d, new Set(["other"])).shots[1].lengthSeconds).toBe(2);
    expect(fitSpeakingLengths({ ...d, scriptType: null }).shots[1].lengthSeconds).toBe(8);
  });

  it("counts the shots a line runs over in its beat before lengthening it (D642)", () => {
    const shots = founder.shots.slice(0, 2).map((s, i) => ({ ...s, beat: "HOOK", vo: i === 0 ? words(15) : "", lengthSeconds: 4 }));
    expect(fitSpeakingLengths({ ...founder, shots }).shots.map((s) => s.lengthSeconds)).toEqual([4, 4]);
  });
});

describe("the gaps left after Reel 41 (D623)", () => {
  it("asks for a Founder-led lead's manner instead of guessing it, and stops asking once it is written", () => {
    const founder = { ...doc, scriptType: "founder-led" as const };
    expect(fillToFinal(founder, notes).some((o) => o.id === `cast.${lead.id}.manner`)).toBe(true);
    expect(fillToFinal(doc, notes).some((o) => o.id === `cast.${lead.id}.manner`)).toBe(false);
    const written = { ...founder, cast: founder.cast.map((c) => (c.isLead ? { ...c, manner: "Seated, calm." } : c)) };
    expect(fillToFinal(written, notes).some((o) => o.id === `cast.${lead.id}.manner`)).toBe(false);
  });

  it("names shots that run well off the target, so the target is not changed to fit them", () => {
    expect(targetRange("35 seconds")).toEqual({ min: 35, max: 35 });
    expect(targetRange("45 to 55 sec")).toEqual({ min: 45, max: 55 });
    expect(targetRange("0:30")).toEqual({ min: 30, max: 30 });
    expect(targetRange("short")).toBeNull();
    const total = Math.round(doc.shots.reduce((n, s) => n + s.lengthSeconds, 0));
    const at = (target: string) => fillToFinal({ ...doc, header: { ...doc.header, targetLength: target } }, notes).find((o) => o.id === "length");
    expect(at(`${total} seconds`)).toBeUndefined();
    expect(at(`${Math.round(total / 2)} seconds`)?.question).toContain(`The shots add up to ${total} s`);
    expect(scriptCopilotPrompt.tasks.edit).toContain("Never change the header's target length unless the person asks");
  });

  it("says why a paste that names another format was set as Founder-led", () => {
    const r = imported({ ...REEL_07_IMPORT, header: { ...REEL_07_IMPORT.header, format: "UGC Reel" }, scriptType: "founder-led", guessed: { ...REEL_07_IMPORT.guessed, scriptType: true } });
    expect(r.reply).toContain('The paste calls it "UGC Reel", but');
  });
});

describe("storyboard panels are sent like any picture (D633)", () => {
  it("holds back only Seedance's profile sheets", async () => {
    const { unusableReferences } = await import("@/lib/video-gen/select-references");
    const ids = ["sb", "lead", "lead:sheet"];
    expect(unusableReferences(ids, { provider: "gemini" })).toBeUndefined();
    expect([...(unusableReferences(ids, { provider: "seedance" }) ?? new Map()).keys()]).toEqual(["lead:sheet"]);
  });
});

describe("spoken words (D625)", () => {
  it("counts the digits of a number as the words it is said in", async () => {
    const { spokenWords } = await import("../speaking-length");
    expect(spokenWords("That’s exactly why I created Jackfruit365 Green Jackfruit Flour.")).toBe(12);
    expect(spokenWords("over 90 days")).toBe(4);
    expect(spokenWords("100% green jackfruit")).toBe(5);
    expect(speakingSeconds("That’s exactly why I created Jackfruit365 Green Jackfruit Flour.")).toBe(7);
  });
});
