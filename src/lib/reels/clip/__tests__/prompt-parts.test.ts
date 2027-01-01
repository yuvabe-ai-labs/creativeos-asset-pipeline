import { describe, expect, it } from "vitest";
import { SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { clipPrompt } from "../prompt";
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

/** Every word a part shows, in order, with the labels put back. */
const words = (parts: PromptPart[]) => parts.map((p) => p.kind === "text" ? p.text
  : [p.opening, ...p.rows.map((r) => `${r.label}: ${r.text}`)].filter(Boolean).join(" ")).join("\n");

describe("readPromptParts", () => {
  it("splits a timecode prompt into its opening lines and one block for each shot", () => {
    const prompt = clipPrompt({ modelId: SEEDANCE_MODEL_ID, reel: reel([shot(), shot({ seconds: 4 })]), pictureCount: 2, avatarIndex: 2 });
    const parts = readPromptParts(prompt);
    const shots = shotsOf(parts);
    expect(shots.map((s) => s.time)).toEqual(["0–2 s", "2–6 s"]);
    expect(shots[0]).toMatchObject({ opening: "Direct cut to a medium shot. She holds the bottle upright." });
    expect(shots[0].rows.map((r) => r.label)).toEqual(["Framing", "Movement", "Camera", "Light", "Product", "Sound", "Her says"]);
    expect(shots[0].rows[0].text).toBe("Bottle in the centre.");
    expect(shots[0].rows[6].text).toBe('"Rushing for the morning train,"');
    expect(parts[0]).toEqual({ kind: "text", text: prompt.split("\n")[0] });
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
