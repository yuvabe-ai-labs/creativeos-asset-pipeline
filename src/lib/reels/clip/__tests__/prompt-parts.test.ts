import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanRewrite } from "../rewrite-check";
import { pictureLines } from "@/components/template-reels/make/clip-prompt-pictures";
import { SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { clipPrompt, KEEP_OUT_CLOSING, REAL_LOOK_OPENING } from "../prompt";
import { readPromptParts, type PromptPart } from "../prompt-parts";

type Shot = Extract<PromptPart, { kind: "shot" }>;
const shotsOf = (parts: PromptPart[]) => parts.filter((p): p is Shot => p.kind === "shot");
import type { Reel, ShotText } from "../../schema";

const shot = (over: Partial<ShotText> = {}): ShotText => ({
  seconds: 2, begins: "Direct cut to a medium shot", happens: "She holds the bottle upright", framing: "Bottle in the centre",
  movement: "Hands cup the bottle", camera: "Eye level, steady", light: "Soft daylight", product: "Whole bottle shown",
  sound: "Robe rustling", speaker: "Her", line: "Rushing for the morning train,", ...over,
} as ShotText);

const reel = (shots: ShotText[], sound: Reel["sound"] = "voice") =>
  ({ productName: "Body Lotion", place: "Bathroom counter", sound, shots: shots.map((text) => ({ text })) }) as unknown as Pick<Reel, "productName" | "place" | "sound" | "shots">;

/** Every word a part shows, in order, with the labels put back. A row with no label is words that had none. */
const words = (parts: PromptPart[]) => parts.map((p) => p.kind !== "shot" ? p.text
  : [p.opening, ...p.rows.map((r) => r.label ? `${r.label}: ${r.text}` : r.text)].filter(Boolean).join(" ")).join("\n");

describe("readPromptParts", () => {
  it("splits a timecode prompt into its opening lines and one block for each shot", () => {
    const prompt = clipPrompt({ modelId: SEEDANCE_MODEL_ID, reel: reel([shot(), shot({ seconds: 4 })]), pictureCount: 2, avatarIndex: 2 });
    const parts = readPromptParts(prompt);
    const shots = shotsOf(parts);
    expect(shots.map((s) => s.time)).toEqual(["0–2 s", "2–6 s"]);
    expect(shots[0]).toMatchObject({ opening: "Direct cut to a medium shot. She holds the bottle upright." });
    expect(shots[0].rows.map((r) => r.label)).toEqual(["Framing", "Movement", "Camera", "Light", "Product", "Sound", "Her says"]);
    expect(shots[0].rows[0].text).toBe("Bottle in the centre.");
    expect(shots[0].rows[5].text).toBe("<Robe rustling>");
    expect(shots[0].rows[6].text).toBe("{Rushing for the morning train,}");
    expect(parts[0]).toEqual({ kind: "text", text: prompt.split("\n")[0] });
  });

  it("with a sheet: still By shot, and the pictures go after the last line that names one", () => {
    const prompt = clipPrompt({ modelId: SEEDANCE_MODEL_ID, reel: reel([shot(), shot({ seconds: 4 })]), pictureCount: 2, avatarIndex: 3, sheet: { panels: 2, across: 2, down: 1 } });
    const parts = readPromptParts(prompt);
    expect(shotsOf(parts).map((s) => s.time)).toEqual(["0–2 s", "2–6 s"]);
    expect(shotsOf(parts)[1].rows.at(-1)).toEqual({ label: "Her says", text: "{Rushing for the morning train,}" });
    expect(parts[0]).toEqual({ kind: "text", text: REAL_LOOK_OPENING });
    expect(parts.at(-1)).toEqual({ kind: "text", text: KEEP_OUT_CLOSING });
    const lines = prompt.split("\n");
    const n = pictureLines(prompt);
    expect(lines[n - 1].startsWith("@Image 4 shows the person on screen.")).toBe(true);
    expect(lines[n].startsWith("Setting:")).toBe(true);
  });

  it("a shot nobody speaks in says so on a row of its own, under the sound", () => {
    const prompt = clipPrompt({ modelId: SEEDANCE_MODEL_ID, reel: reel([shot({ line: "" }), shot({ line: "", sound: "", framing: "", movement: "", camera: "", light: "", product: "" })]), pictureCount: 1, avatarIndex: null });
    const shots = shotsOf(readPromptParts(prompt));
    expect(shots[0].rows.slice(-2)).toEqual([{ label: "Sound", text: "<Robe rustling>" }, { label: "", text: "Nobody speaks." }]);
    expect(shots[1]).toMatchObject({ opening: "Direct cut to a medium shot. She holds the bottle upright.", rows: [{ label: "", text: "Nobody speaks." }] });
  });

  it("still reads a prompt kept before sound and speech were marked", () => {
    const prompt = '@Image 1 show the product, Body Lotion. Keep it exactly as pictured.\n0-2s: Direct cut. She holds it. Framing: Centre. Sound: Robe rustling. Her says: "Rushing for the morning train,"\n2-4s: She sits. Sound: Room tone.\nNo on-screen text.';
    const parts = readPromptParts(prompt);
    const shots = shotsOf(parts);
    expect(shots[0]).toEqual({ kind: "shot", time: "0–2 s", opening: "Direct cut. She holds it.", rows: [
      { label: "Framing", text: "Centre." }, { label: "Sound", text: "Robe rustling." }, { label: "Her says", text: '"Rushing for the morning train,"' },
    ] });
    expect(shots[1].rows).toEqual([{ label: "Sound", text: "Room tone." }]);
    expect(words(parts)).toBe(prompt.replace(/^\d+-\d+s: /gm, ""));
  });

  it("names the shot in a prompt written as numbered shots", () => {
    const prompt = "Image 1 shows the product.\nShot 1 [0–3 s] She walks in. Camera: Low angle.\nShot 2 [3–5 s] She sits.";
    const shots = shotsOf(readPromptParts(prompt));
    expect(shots.map((s) => s.time)).toEqual(["Shot 1 · 0–3 s", "Shot 2 · 3–5 s"]);
    expect(shots[0]).toMatchObject({ opening: "She walks in.", rows: [{ label: "Camera", text: "Low angle." }] });
    expect(shots[1]).toMatchObject({ opening: "She sits.", rows: [] });
  });

  it("loses no word of what was sent", () => {
    for (const sound of ["voice", "music"] as const) {
      const prompt = clipPrompt({ modelId: SEEDANCE_MODEL_ID, reel: reel([shot(), shot({ framing: "", line: "" }), shot({ begins: "", happens: "" })], sound), pictureCount: 1, avatarIndex: null });
      const bare = prompt.replace(/^\d+-\d+s: /gm, "");
      expect(words(readPromptParts(prompt))).toBe(bare);
    }
  });

  it("a prompt with no shot lines is plain lines, blank ones dropped", () => {
    expect(readPromptParts("One line.\n\nAnother: with a colon.")).toEqual([{ kind: "text", text: "One line." }, { kind: "text", text: "Another: with a colon." }]);
  });
});

// D744 — a prompt rewritten in Seedance's own form: headings in 【】, and each shot over several lines.
describe("readPromptParts, for a rewritten prompt", () => {
  const fixture = (name: string) => readFileSync(resolve(process.cwd(), "src/lib/reels/clip/__tests__/fixtures", name), "utf8").replace(/\r\n/g, "\n");
  const astra = cleanRewrite(fixture("rewrite-astra.txt"));
  const parts = readPromptParts(astra);
  const bare = (s: string) => s.replace(/\s+/g, "");

  it("reads nine shots under their times, each with its sound and its spoken line on rows", () => {
    const shots = shotsOf(parts);
    expect(shots.map((s) => s.time)).toEqual(["0–2 s", "2–4 s", "4–5 s", "5–7 s", "7–9 s", "9–11 s", "11–13 s", "13–15 s", "15–16 s"]);
    expect(shots[0].opening.startsWith("Direct cut to an eye-level")).toBe(true);
    expect(shots[0].rows).toEqual([
      { label: "Sound", text: "<Soft robe rustling.>" },
      { label: "", text: "The woman speaks on screen in natural conversational English, with a slightly hurried morning delivery: {Rushing for the morning train,}" },
    ]);
    expect(shots[2].rows).toEqual([{ label: "Sound", text: "<Fingers brushing the bottle cap.>" }, { label: "", text: "No speech." }]);
  });

  it("every 【】 line is a heading, in the order written", () => {
    const headings = parts.flatMap((p) => (p.kind === "heading" ? [p.text] : []));
    expect(headings).toEqual(astra.split("\n").filter((l) => l.startsWith("【")));
    expect(headings).toEqual(["【Generation Goal】", "【Reference Asset Roles】", "【Subjects and Relationships】", "【Event Script】", "【Sound and Dialogue】", "【Maintain Consistency】"]);
  });

  it("the last shot ends at the next heading", () => {
    const last = shotsOf(parts).at(-1)!;
    expect(last.rows.at(-1)).toEqual({ label: "", text: "No speech." });
    const after = parts.slice(parts.indexOf(last) + 1);
    expect(after[0]).toEqual({ kind: "heading", text: "【Sound and Dialogue】" });
    expect(after[1].kind).toBe("text");
  });

  it("loses no word of what was sent", () => {
    const shown = parts.map((p) => p.kind === "shot"
      ? [p.opening, ...p.rows.map((r) => (r.label ? `${r.label}: ${r.text}` : r.text))].join("\n")
      : p.text).join("\n");
    expect(bare(shown)).toBe(bare(astra.replace(/^\d+–\d+s: /gm, "")));
  });

  it("the pictures go after the last line that names one, ahead of the first shot", () => {
    const lines = astra.split("\n").filter((l) => l.trim());
    const n = pictureLines(astra);
    expect(lines[n - 1].startsWith("The woman from @Image 9 is the only person on screen")).toBe(true);
    expect(lines.slice(n).findIndex((l) => l.startsWith("0–2s:"))).toBeGreaterThan(0);
  });

  it("reads a shot headed by its number: the time under the number, the shot's words as its first row", () => {
    const read = readPromptParts(cleanRewrite(fixture("rewrite-astra-storyboard.txt")));
    const shots = shotsOf(read);
    expect(shots.map((s) => s.time)).toEqual(["Shot 1 · 0–2 s", "Shot 2 · 2–4 s", "Shot 3 · 4–5 s", "Shot 4 · 5–7 s", "Shot 5 · 7–9 s", "Shot 6 · 9–11 s", "Shot 7 · 11–13 s", "Shot 8 · 13–15 s", "Shot 9 · 15–16 s"]);
    expect(shots[0].opening).toBe("");
    expect(shots[0].rows[0].label).toBe("");
    expect(shots[0].rows[0].text.startsWith("Direct cut to an eye-level")).toBe(true);
    expect(shots[0].rows[1]).toEqual({ label: "Sound", text: "<Robe rustling softly>" });
    expect(shots[0].rows[2].text.endsWith("{Rushing for the morning train,}")).toBe(true);
  });

  it("a prompt with no 【 line is read exactly as before", () => {
    const builder = fixture("rewrite-builder.txt");
    const read = readPromptParts(builder);
    expect(read.some((p) => p.kind === "heading")).toBe(false);
    expect(shotsOf(read)).toHaveLength(9);
    expect(shotsOf(read)[0].rows.map((r) => r.label)).toEqual(["Framing", "Movement", "Camera", "Light", "Product", "Sound", "Her says"]);
    expect(words(read)).toBe(builder.trim().replace(/^\d+-\d+s: /gm, ""));
  });
});
