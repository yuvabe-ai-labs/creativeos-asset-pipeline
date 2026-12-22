import { describe, expect, it } from "vitest";
import { HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { reel } from "@/lib/reels/__tests__/fixtures";
import type { ClipAvatar, ReelClip } from "@/lib/reels/schema";
import { initialChoice, withModel, type MakeChoice } from "../use-make-it";

const clip = (over: Partial<ReelClip> = {}): ReelClip => ({
  id: "run-1", status: "failed", error: "Could not make this clip.", modelId: HAPPY_WAN_PRIME_MODEL_ID, shape: "16:9", seconds: 18,
  videoUrl: null, avatar: { kind: "picture", url: "https://x/p2.jpg" }, skipped: ["https://x/p1.jpg"], version: null,
  createdAt: "2026-12-22T10:00:00.000Z", ...over,
});
const picture: ClipAvatar = { kind: "picture", url: "https://x/p1.jpg" };
const brand: ClipAvatar = { kind: "avatar", avatarId: "a1", url: "https://x/front.png" };
const choice = (over: Partial<MakeChoice> = {}): MakeChoice => ({ modelId: HAPPY_WAN_MODEL_ID, shape: "9:16", avatar: null, skipped: [], ...over });

describe("initialChoice", () => {
  it("of a reel with no clip is Seedance, upright, no avatar, nothing skipped", () => {
    expect(initialChoice(reel())).toEqual({ modelId: SEEDANCE_MODEL_ID, shape: "9:16", avatar: null, skipped: [] });
  });
  it("with a failed newest clip is that clip's model, shape, avatar and skipped", () => {
    const ready = clip({ id: "v1", status: "ready", modelId: SEEDANCE_MODEL_ID, shape: "9:16", avatar: null, skipped: [], version: 1 });
    expect(initialChoice(reel({ clips: [ready, clip()] }))).toEqual({
      modelId: HAPPY_WAN_PRIME_MODEL_ID, shape: "16:9", avatar: { kind: "picture", url: "https://x/p2.jpg" }, skipped: ["https://x/p1.jpg"],
    });
  });
  it("falls back to the default model when the clip's model is no longer one of the three", () => {
    expect(initialChoice(reel({ clips: [clip({ modelId: "other:model" })] })).modelId).toBe(SEEDANCE_MODEL_ID);
  });
});

describe("withModel", () => {
  it("from HappyWan with a picture avatar to Seedance clears it", () => {
    expect(withModel(choice({ avatar: picture }), SEEDANCE_MODEL_ID, false)).toEqual(choice({ modelId: SEEDANCE_MODEL_ID, avatar: null }));
  });
  it("to Seedance keeps a brand avatar made with Seedream, and clears one that was not", () => {
    expect(withModel(choice({ avatar: brand }), SEEDANCE_MODEL_ID, true).avatar).toEqual(brand);
    expect(withModel(choice({ avatar: brand }), SEEDANCE_MODEL_ID, false).avatar).toBeNull();
  });
  it("back to HappyWan keeps whatever is set", () => {
    const seedance = choice({ modelId: SEEDANCE_MODEL_ID, avatar: brand, skipped: ["https://x/p1.jpg"] });
    expect(withModel(seedance, HAPPY_WAN_MODEL_ID, true)).toEqual({ ...seedance, modelId: HAPPY_WAN_MODEL_ID });
    expect(withModel(choice({ avatar: picture }), HAPPY_WAN_PRIME_MODEL_ID, false).avatar).toEqual(picture);
  });
});
