import { describe, it, expect } from "vitest";
import { printScript } from "../print";
import { scriptDocSchema, type ScriptDoc } from "../schema";
import reel01 from "../fixtures/reel-01.json";
import { shotLabel } from "../storyboard";

const doc = scriptDocSchema.parse(reel01);
const tableRows = (text: string) =>
  text.split("\n").filter((l) => /^\| S\d+ \| /.test(l));

describe("printScript", () => {
  const text = printScript(doc);

  it("opens with the reel's title line and header row", () => {
    expect(text.startsWith("**Reel 01  Golu starts today**\n")).toBe(true);
    expect(text).toContain(
      "| UGC | South   ·   Sun 11 Oct (first day of Navratri)   ·   Navratri / Golu   ·   9:16, 45 to 55 sec   ·   AI-generated |",
    );
  });

  it("prints the three sections the outlines use, with the cast as Character", () => {
    expect(text).toContain("**Purpose.**  Open the series on the first morning of Golu");
    expect(text).toContain(
      "**Character.**  Meenakshi, 54, Chennai. Cotton saree in the kitchen, silk with a zari border for guests. Glass bangles, kumkum pottu, reading glasses on a chain. Easy, amused English with a Tamil lilt. Her husband, 58, in a veshti.",
    );
    expect(text).toContain("**Setting and camera.**  Chennai flat with a Golu");
  });

  it("prints the table with a Shot column naming every shot S1, S2… in order (D380)", () => {
    expect(text).toContain("| Shot | Beat | Visual | VO | On-screen text |\n| :---- | :---- | :---- | :---- | :---- |");
    const rows = tableRows(text);
    expect(rows).toHaveLength(14);
    expect(rows[0]).toBe("| S1 | **HOOK 0-3s** | First morning of Golu. Early light in the hall. Meenakshi straightens the last doll on the steps. | Golu starts today. | **Golu starts today.** |");
    expect(rows[8]).toContain("| S9 | **BODY 33-35.5s** |");
    expect(rows.map((r) => r.split(" | ")[0])).toEqual(doc.shots.map((_, i) => `| S${i + 1}`));
  });

  it("leaves a carried card empty, not bold markers: the beat's first shot holds it", () => {
    const rows = tableRows(text);
    expect(rows[0].endsWith("| **Golu starts today.** |")).toBe(true);
    expect(rows[1].endsWith("| Nine nights of guests, and the kitchen doesn't close. |  |")).toBe(true);
  });

  it("prints disclaimers and watch-outs after the table", () => {
    const table = text.indexOf("| Beat |");
    expect(text.indexOf("**Disclaimers.**  D3 applies")).toBeGreaterThan(table);
    expect(text).toContain("**Watch-outs**\n\n* Post Sun 11 Oct");
    expect(text).toContain("* Sundal on the Golu tray, no mithai.");
  });

  it("keeps five cells when text holds a pipe or a line break", () => {
    const tricky: ScriptDoc = structuredClone(doc);
    tricky.shots[0] = { ...tricky.shots[0], visual: "Left | right\nnext line", vo: "A | B" };
    const row = tableRows(printScript(tricky))[0];
    expect(row).toBe("| S1 | **HOOK 0-3s** | Left \\| right next line | A \\| B | **Golu starts today.** |");
    expect(row.split(/(?<!\\)\|/).length).toBe(7); // 5 cells between 6 pipes
  });

  it("omits empty sections and a missing reel number", () => {
    const bare: ScriptDoc = structuredClone(doc);
    bare.header = { ...bare.header, reelNumber: null };
    bare.context = { ...bare.context, disclaimers: "", watchOuts: [] };
    const out = printScript(bare);
    expect(out.startsWith("**Golu starts today**\n")).toBe(true);
    expect(out).not.toContain("**Disclaimers.**");
    expect(out).not.toContain("**Watch-outs**");
  });

  it("prints a cast member with no description by name", () => {
    const named: ScriptDoc = structuredClone(doc);
    named.cast[1] = { ...named.cast[1], description: "" };
    expect(printScript(named)).toContain("a Tamil lilt. Meenakshi's husband.");
  });
});

describe("shotLabel", () => {
  it("names shots S1, S2… from a zero-based index", () => {
    expect(shotLabel(0)).toBe("S1");
    expect(shotLabel(13)).toBe("S14");
  });
});

// D621 — a cast description that names neither the person nor their role keeps the name, so the
// canvas parse still knows who "he" is.
describe("printScript Character names (D621)", () => {
  const cast = [
    { id: "papa", name: "Papa", isLead: true, avatarId: null, description: "A retired man has always paid in cash." },
    { id: "daughter", name: "Daughter", isLead: false, avatarId: null, description: "His daughter" },
    { id: "vendor", name: "Vendor", isLead: false, avatarId: null, description: "vegetable stall vendor" },
  ];
  it("puts the name before a description that does not say who it is", () => {
    const text = printScript({ ...doc, cast } as ScriptDoc);
    expect(text).toContain("**Character.**  Papa: A retired man has always paid in cash. His daughter vegetable stall vendor");
  });
});

describe("printScript speaker labels (D642)", () => {
  const two: ScriptDoc = {
    ...doc,
    cast: [
      { id: "ramya", name: "Ramya", description: "shop owner", avatarId: null, isLead: true },
      { id: "james", name: "James", description: "customer", avatarId: null, isLead: false },
    ],
    shots: [
      { ...doc.shots[0], vo: "Then you need Karthigai cotton.", voSpeaker: "ramya", onScreen: ["ramya", "james"] },
      {
        ...doc.shots[0],
        vo: "James (to Ramya): It's beautiful. Will she like it? Ramya (to James): She will.",
        voSpeaker: "james",
        onScreen: ["ramya", "james"],
      },
      { ...doc.shots[0], vo: "Narrator: Since 1987.", voSpeaker: "narrator", onScreen: [] },
    ],
  };
  const rows = tableRows(printScript(two, { speakers: true }));

  it("names the speaker of a plain line", () => {
    expect(rows[0]).toContain("| Ramya (to camera): Then you need Karthigai cotton. |");
  });

  it("prints a line that already names its speaker as written, without a second label", () => {
    expect(rows[1]).toContain("| James (to Ramya): It's beautiful. Will she like it? Ramya (to James): She will. |");
    expect(rows[1]).not.toContain("James (to camera)");
    expect(rows[2]).toContain("| Narrator: Since 1987. |");
    expect(rows[2]).not.toContain("Narrator: Narrator:");
  });
});
