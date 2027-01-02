import { describe, expect, it } from "vitest";
import { HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { seededPrice } from "@/lib/ai-models/test-prices";
import { videoEstimateUsd } from "@/lib/ai-models/video-price";
import { creditsFromUsd, DEFAULT_CREDIT_SETTINGS } from "@/lib/credits/units";
import type { Reel, ShotText } from "../../schema";
import { avatarFits, CLIP_DEFAULT_MODEL, CLIP_DEFAULT_SHAPE, isClipModel, takesPhoto, type ClipModelId } from "../models";
import { clipPrompt } from "../prompt";
import { CLIP_REFUSALS, clipReferences, clipRefusal, clipSeconds, needsAvatar } from "../request";
import { clipCredits } from "../cost";

const shot = (over: Partial<ShotText> = {}): { text: ShotText } => ({
  text: { label: "hook", job: "", begins: "She starts.", camera: "Handheld", light: "Warm", happens: "She lifts the bottle.",
    framing: "Close", movement: "Slow push", product: "Label faces camera", seconds: 3, sound: "Room tone", line: "", speaker: "Asha", ...over } as ShotText,
});
const reel = (over: Record<string, unknown> = {}) => ({
  productName: "Gel", place: "A kitchen", sound: "voice" as const, onScreen: "person" as const, status: "ready" as const,
  shots: [shot({ line: "Twelve-hour shift." }), shot()].map((s, i) => ({ id: `s${i}`, position: i, sketch: { status: "ready", url: null, error: null }, ...s })),
  ...over,
}) as unknown as Reel;
const avatar = { kind: "avatar", avatarId: "a1", url: "https://x/a.jpg" } as const;

describe("models", () => {
  it("knows the three models and the defaults", () => {
    expect(isClipModel(SEEDANCE_MODEL_ID)).toBe(true);
    expect(isClipModel("kling")).toBe(false);
    expect(CLIP_DEFAULT_MODEL).toBe(SEEDANCE_MODEL_ID);
    expect(CLIP_DEFAULT_SHAPE).toBe("9:16");
    expect(takesPhoto(SEEDANCE_MODEL_ID)).toBe(false);
    expect(takesPhoto(HAPPY_WAN_MODEL_ID)).toBe(true);
  });
  it("avatarFits: Seedance takes only a picture made with Seedream; every other model takes any", () => {
    expect(avatarFits(SEEDANCE_MODEL_ID, false)).toBe(false);
    expect(avatarFits(SEEDANCE_MODEL_ID, true)).toBe(true);
    expect(avatarFits(HAPPY_WAN_MODEL_ID, false)).toBe(true);
    expect(avatarFits(HAPPY_WAN_PRIME_MODEL_ID, false)).toBe(true);
  });
});

describe("clipPrompt", () => {
  const SHOT = "She starts. She lifts the bottle. Framing: Close. Movement: Slow push. Camera: Handheld. Light: Warm. Product: Label faces camera.";
  const STORY = "She is worn out after her shift but has guests tonight, so she freshens up and opens the door smiling.";

  it("writes Seedance's form: no music, what each picture is for, the shots with marked sound and speech, then the rules", () => {
    const p = clipPrompt({ modelId: SEEDANCE_MODEL_ID, reel: reel({ premise: STORY }), pictureCount: 2, avatarIndex: 2 });
    // The idea's story sentence is not sent: it can name what no shot shows.
    expect(p).not.toContain(STORY);
    expect(p.split("\n")).toEqual([
      "No background music or soundtrack at any point.",
      "@Image 1 and @Image 2 are pictures of one and the same product, Gel. Keep it exactly as pictured, and show only one of it.",
      "@Image 3 shows the person on screen. Use the face and hair only, not the clothes or the background. Keep this person the same in every shot.",
      "Setting: A kitchen.",
      `0-3s: ${SHOT} Sound: <Room tone> Asha says: {Twelve-hour shift.}`,
      `3-6s: ${SHOT} Sound: <Room tone> Nobody speaks.`,
      "No subtitles or on-screen text, apart from the product's own label.",
      "Natural sound and the spoken lines only. No music.",
    ]);
  });
  it("Seedance: one picture is one picture, and no avatar is no line about a person", () => {
    const p = clipPrompt({ modelId: SEEDANCE_MODEL_ID, reel: reel(), pictureCount: 1, avatarIndex: null });
    expect(p.split("\n").slice(0, 2)).toEqual([
      "No background music or soundtrack at any point.",
      "@Image 1 shows the product, Gel. Keep it exactly as pictured, and show only one of it.",
    ]);
    expect(p).not.toContain("person on screen");
  });
  it("Seedance: the marks never come from the board's own words", () => {
    const p = clipPrompt({ modelId: SEEDANCE_MODEL_ID, reel: reel({ shots: [{ id: "s", position: 0, sketch: {}, ...shot({ sound: "A <soft> click.", line: "It {just} works." }) }] }), pictureCount: 1, avatarIndex: null });
    expect(p).toContain("Sound: <A soft click> Asha says: {It just works.}");
  });
  it("Seedance: a shot with no sound still says who speaks, or that nobody does", () => {
    const shots = [shot({ sound: "", line: "Twelve-hour shift." }), shot({ sound: "" })].map((s, i) => ({ id: `s${i}`, position: i, sketch: {}, ...s }));
    const lines = clipPrompt({ modelId: SEEDANCE_MODEL_ID, reel: reel({ shots }), pictureCount: 1, avatarIndex: null }).split("\n");
    expect(lines[3]).toBe(`0-3s: ${SHOT} Asha says: {Twelve-hour shift.}`);
    expect(lines[4]).toBe(`3-6s: ${SHOT} Nobody speaks.`);
  });
  it("Seedance, a reel with no voice: no spoken line and no word about speech in a shot", () => {
    const m = clipPrompt({ modelId: SEEDANCE_MODEL_ID, reel: reel({ sound: "music" }), pictureCount: 1, avatarIndex: null });
    expect(m).not.toContain("says:");
    expect(m).not.toContain("Nobody speaks.");
    expect(m).toContain(`0-3s: ${SHOT} Sound: <Room tone>\n`);
    expect(m.trim().endsWith("Natural sound only. No music.")).toBe(true);
  });
  it("writes HappyWan's form exactly as before, with none of Seedance's marks", () => {
    const p = clipPrompt({ modelId: HAPPY_WAN_MODEL_ID, reel: reel({ premise: STORY }), pictureCount: 2, avatarIndex: null });
    expect(p.split("\n")).toEqual([
      "Image 1 and Image 2 show the product, Gel. Keep it exactly as pictured.",
      "Setting: A kitchen.",
      `Shot 1 [0–3 s] ${SHOT} Sound: Room tone. Asha says: "Twelve-hour shift."`,
      `Shot 2 [3–6 s] ${SHOT} Sound: Room tone.`,
      "No on-screen text.",
      "Natural sound and the spoken lines only. No music.",
    ]);
    const withAvatar = clipPrompt({ modelId: HAPPY_WAN_MODEL_ID, reel: reel({ sound: "music" }), pictureCount: 1, avatarIndex: 1 });
    expect(withAvatar.split("\n").slice(0, 2)).toEqual([
      "Image 1 show the product, Gel. Keep it exactly as pictured.",
      "Image 2 is the person on screen. Keep this person the same in every shot.",
    ]);
    expect(withAvatar.trim().endsWith("No on-screen text.\nNatural sound only. No music.")).toBe(true);
  });
});

describe("clipReferences", () => {
  const pictures = ["p1", "p2", "p3"];
  it("Seedance drops skipped, avatar last", () => {
    expect(clipReferences({ modelId: SEEDANCE_MODEL_ID, pictures, skipped: ["p2"], avatar })).toEqual({ urls: ["p1", "p3", "https://x/a.jpg"], avatarIndex: 2, sheetIndex: null });
    expect(clipReferences({ modelId: SEEDANCE_MODEL_ID, pictures, skipped: [], avatar: null })).toEqual({ urls: pictures, avatarIndex: null, sheetIndex: null });
  });
  it("an unticked picture is left out on every model", () => {
    expect(clipReferences({ modelId: HAPPY_WAN_MODEL_ID, pictures, skipped: ["p2"], avatar }).urls).toEqual(["p1", "p3", "https://x/a.jpg"]);
  });
  it("a sheet goes first; the product's pictures and the avatar each move one later", () => {
    expect(clipReferences({ modelId: SEEDANCE_MODEL_ID, pictures: ["a", "b"], skipped: [], avatar, sheet: "s" }))
      .toEqual({ urls: ["s", "a", "b", avatar.url], avatarIndex: 3, sheetIndex: 0 });
  });
  it("no sheet: exactly as before", () => {
    expect(clipReferences({ modelId: SEEDANCE_MODEL_ID, pictures: ["a", "b"], skipped: [], avatar }))
      .toEqual({ urls: ["a", "b", avatar.url], avatarIndex: 2, sheetIndex: null });
  });
  it("a sheet and no avatar", () => {
    expect(clipReferences({ modelId: SEEDANCE_MODEL_ID, pictures: ["a"], skipped: [], avatar: null, sheet: "s" }))
      .toEqual({ urls: ["s", "a"], avatarIndex: null, sheetIndex: 0 });
  });
});

describe("clipRefusal", () => {
  const base = { reel: { status: "ready" as const, onScreen: "person" as const, shots: reel().shots.concat(Array.from({ length: 8 }, () => shot({ seconds: 3 })).map((s, i) => ({ id: `x${i}`, position: i + 2, sketch: { status: "ready" as const, url: null, error: null }, ...s }))) },
    modelId: SEEDANCE_MODEL_ID as ClipModelId, label: "Seedance 2.5", limits: { min: 4, max: 30 }, avatar, pictureCount: 2, skipped: [] as string[] };
  it("is null for a good reel (30 s fits)", () => {
    expect(clipSeconds(base.reel.shots)).toBe(30);
    expect(clipRefusal(base)).toBeNull();
  });
  it("refuses in order", () => {
    for (const status of ["writing", "drawing", "failed"] as const) expect(clipRefusal({ ...base, reel: { ...base.reel, status } })).toBe(CLIP_REFUSALS.notReady);
    expect(clipRefusal({ ...base, avatar: null })).toBe(CLIP_REFUSALS.noAvatar);
    expect(clipRefusal({ ...base, reel: { ...base.reel, onScreen: "hands" }, avatar: null })).toBeNull();
    expect(clipRefusal({ ...base, skipped: ["a", "b"] })).toBe(CLIP_REFUSALS.noPicture);
    // The same on every model: a clip is made from at least one product picture.
    expect(clipRefusal({ ...base, modelId: HAPPY_WAN_MODEL_ID, skipped: ["a", "b"] })).toBe(CLIP_REFUSALS.noPicture);
    expect(clipRefusal({ ...base, limits: { min: 4, max: 29 } })).toBe(CLIP_REFUSALS.tooLong("Seedance 2.5", 29));
    expect(clipRefusal({ ...base, limits: { min: 31, max: 40 } })).toBe(CLIP_REFUSALS.tooShort("Seedance 2.5", 31));
    expect(needsAvatar("person")).toBe(true);
    expect(needsAvatar("none")).toBe(false);
  });
});

describe("clipCredits", () => {
  it("is the reserved sum, null without a price", () => {
    const price = seededPrice(SEEDANCE_MODEL_ID);
    const a = { seconds: 10, resolution: "720p", audioEnabled: true, images: 2 };
    const usd = videoEstimateUsd(price, { durationSeconds: 10, audioEnabled: true, resolution: "720p", images: 2 });
    expect(clipCredits(price, DEFAULT_CREDIT_SETTINGS, a)).toBe(usd === null ? null : creditsFromUsd(usd, DEFAULT_CREDIT_SETTINGS));
    expect(clipCredits(null, DEFAULT_CREDIT_SETTINGS, a)).toBeNull();
    expect(clipCredits(price, null, a)).toBeNull();
  });
});
