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
  it("avatarFits", () => {
    const pic = { kind: "picture", url: "u" } as const;
    expect(avatarFits(SEEDANCE_MODEL_ID, pic, true)).toBe(false);
    expect(avatarFits(SEEDANCE_MODEL_ID, avatar, false)).toBe(false);
    expect(avatarFits(SEEDANCE_MODEL_ID, avatar, true)).toBe(true);
    expect(avatarFits(HAPPY_WAN_MODEL_ID, pic, false)).toBe(true);
    expect(avatarFits(HAPPY_WAN_PRIME_MODEL_ID, avatar, false)).toBe(true);
  });
});

describe("clipPrompt", () => {
  it("writes Seedance's form", () => {
    const p = clipPrompt({ modelId: SEEDANCE_MODEL_ID, reel: reel(), pictureCount: 2, avatarIndex: 2 });
    expect(p).toContain("@Image 1");
    expect(p).toContain("@Image 2");
    expect(p).toContain("@Image 3 is the person on screen");
    expect(p).toContain("Setting: A kitchen.");
    expect(p).toMatch(/^0-3s: /m);
    expect(p).toMatch(/^3-6s: /m);
    expect(p).toContain('says: "Twelve-hour shift."');
    expect(p).not.toContain("Shot 1 [");
    expect(p.trim().endsWith("Natural sound and the spoken lines only. No music.")).toBe(true);
    expect(p).toContain("No on-screen text.");
  });
  it("writes HappyWan's form", () => {
    const p = clipPrompt({ modelId: HAPPY_WAN_MODEL_ID, reel: reel(), pictureCount: 2, avatarIndex: null });
    expect(p).toContain("Image 1");
    expect(p).not.toContain("@Image");
    expect(p).toContain("Shot 1 [0–3 s] ");
    expect(p).toContain("Shot 2 [3–6 s] ");
    expect(p).not.toContain("is the person on screen");
  });
  it("leaves out an empty line, and every line for music", () => {
    const p = clipPrompt({ modelId: SEEDANCE_MODEL_ID, reel: reel({ shots: [{ id: "s", position: 0, sketch: {}, ...shot() }] }), pictureCount: 1, avatarIndex: null });
    expect(p).not.toContain("says:");
    const m = clipPrompt({ modelId: SEEDANCE_MODEL_ID, reel: reel({ sound: "music" }), pictureCount: 1, avatarIndex: null });
    expect(m).not.toContain("says:");
    expect(m.trim().endsWith("Natural sound only. No music.")).toBe(true);
  });
});

describe("clipReferences", () => {
  const pictures = ["p1", "p2", "p3"];
  it("Seedance drops skipped, avatar last", () => {
    expect(clipReferences({ modelId: SEEDANCE_MODEL_ID, pictures, skipped: ["p2"], avatar })).toEqual({ urls: ["p1", "p3", "https://x/a.jpg"], avatarIndex: 2 });
    expect(clipReferences({ modelId: SEEDANCE_MODEL_ID, pictures, skipped: [], avatar: null })).toEqual({ urls: pictures, avatarIndex: null });
  });
  it("an unticked picture is left out on every model", () => {
    expect(clipReferences({ modelId: HAPPY_WAN_MODEL_ID, pictures, skipped: ["p2"], avatar }).urls).toEqual(["p1", "p3", "https://x/a.jpg"]);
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
