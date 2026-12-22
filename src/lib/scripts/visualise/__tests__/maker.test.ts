import { describe, it, expect, vi } from "vitest";
import { GENERATED, makeAvatar, makeImage, makeViews } from "@/lib/avatars/__tests__/fixtures";
import type { Avatar } from "@/lib/avatars/schema";
import {
  castChipStatus, castSlotLine, finishAvatar, previewLockedReason, makeGeneratedAvatar, nextMakerStep, reusableFor, type MakerDeps,
} from "../maker";
import { MEENAKSHI_AVATAR, readyAvatar, reel01Doc } from "./fixtures";
import { seededPrice } from "@/lib/ai-models/test-prices";
import { seededModelCatalog, seededSettingsRow } from "@/lib/ai-models/test-catalog";
import { imageModelsFrom } from "@/lib/ai-models/model-lists";
import { estimateAvatarImageCredits, estimateSheetCredits } from "@/lib/avatars/generation";
import { estimateMakeCredits } from "../maker";
import { VISUALISE_AVATAR_MODEL_ID } from "../constants";

const S = seededSettingsRow();

const meenakshi = reel01Doc().cast[0];
const draft = (over: Partial<Avatar> = {}) =>
  makeAvatar({ id: "new", status: "draft", front: null, sheet: null, sheetViews: null, likenessConsentAt: null, ...over });

function deps(calls: string[]): MakerDeps {
  const generatedFront = { ...makeImage(GENERATED), url: "https://x/face.png" };
  return {
    createAndLink: vi.fn(async (fields: { name: string; story: string }) => { calls.push(`create:${fields.name}`); return draft(); }),
    describe: vi.fn(async (instructions: string) => {
      calls.push(`brief:${instructions}`);
      return { description: "A 40-year-old South Asian woman.", attributes: { gender: "Female" } };
    }),
    generateFront: vi.fn(async (_id: string, front: { description: string }) => { calls.push(`face:${front.description}`); return { generationId: "g1" }; }),
    pickFront: vi.fn(async () => { calls.push("pick"); return draft({ front: generatedFront, sheetStale: true }); }),
    generateViews: vi.fn(async () => { calls.push("views"); return draft({ front: generatedFront, sheetViews: makeViews() }); }),
    markReady: vi.fn(async () => { calls.push("save"); return draft({ front: generatedFront, sheetViews: makeViews(), status: "ready" }); }),
    onStep: vi.fn(),
  };
}

describe("makeGeneratedAvatar (D339)", () => {
  it("makes and links a new avatar, then the brief, the face from it, the four views, and saves it", async () => {
    const calls: string[] = [];
    const avatar = await makeGeneratedAvatar(deps(calls), { member: meenakshi, avatar: null, instructions: "", fresh: false });
    expect(calls).toEqual(["create:Meenakshi", "brief:", "face:A 40-year-old South Asian woman.", "pick", "views", "save"]);
    expect(avatar.status).toBe("ready");
  });

  it("draws the face from the brief, attributes and all, never from the script's raw words (D395)", async () => {
    const d = deps([]);
    await makeGeneratedAvatar(d, { member: meenakshi, avatar: null, instructions: "", fresh: false });
    expect(d.generateFront).toHaveBeenCalledWith("new", {
      description: "A 40-year-old South Asian woman.", attributes: { gender: "Female" },
    });
  });

  it("resumes a linked draft from the first step not done, so a failed view is retried without a new face", async () => {
    const calls: string[] = [];
    await makeGeneratedAvatar(deps(calls), {
      member: meenakshi, avatar: draft({ front: makeImage(GENERATED) }), instructions: "", fresh: false,
    });
    expect(calls).toEqual(["views", "save"]);
  });

  it("Regenerate avatar always makes a new face, briefed with the instructions", async () => {
    const calls: string[] = [];
    const ready = makeAvatar({ front: makeImage(GENERATED), sheetViews: makeViews(), status: "ready" });
    await makeGeneratedAvatar(deps(calls), { member: meenakshi, avatar: ready, instructions: "Greyer at the temples", fresh: true });
    expect(calls.slice(0, 2)).toEqual(["brief:Greyer at the temples", "face:A 40-year-old South Asian woman."]);
  });

  it("makes a new avatar rather than turning a real person's photo into a generated face", async () => {
    const calls: string[] = [];
    await makeGeneratedAvatar(deps(calls), { member: meenakshi, avatar: makeAvatar(), instructions: "", fresh: true });
    expect(calls[0]).toBe("create:Meenakshi");
  });
});

describe("finishAvatar", () => {
  it("waits for permission on a real person's photo before making views", async () => {
    const calls: string[] = [];
    await expect(finishAvatar(deps(calls), draft({ front: makeImage() }))).rejects.toThrow(/permission/);
    expect(calls).toEqual([]);
  });

  it("is a no-op for an avatar that is already saved with its four views", async () => {
    const calls: string[] = [];
    const done = makeAvatar({ sheetViews: makeViews() });
    expect(await finishAvatar(deps(calls), done)).toBe(done);
    expect(calls).toEqual([]);
  });
});

describe("the slot's rules", () => {
  it("nextMakerStep follows the avatar", () => {
    expect(nextMakerStep(null)).toBe("face");
    expect(nextMakerStep(draft({ front: makeImage() }))).toBeNull(); // a real person waits for permission
    expect(nextMakerStep(draft({ front: makeImage(GENERATED) }))).toBe("views");
    expect(nextMakerStep(draft({ front: makeImage(GENERATED), sheetViews: makeViews() }))).toBe("save");
    expect(nextMakerStep(makeAvatar({ sheetViews: makeViews() }))).toBeNull();
  });

  it("reusableFor keeps a face's kind: a photo is never regenerated, a generated face never replaced by a photo", () => {
    expect(reusableFor("ai", makeAvatar({ front: makeImage(GENERATED) }))?.id).toBe("a1");
    expect(reusableFor("ai", makeAvatar())).toBeNull();
    expect(reusableFor("photo", makeAvatar())?.id).toBe("a1");
    expect(reusableFor("photo", makeAvatar({ front: makeImage(GENERATED) }))).toBeNull();
    expect(reusableFor("photo", draft())?.id).toBe("new");
    expect(reusableFor("ai", makeAvatar({ archivedAt: "2026-10-08T00:00:00.000Z" }))).toBeNull();
  });

  it("castSlotLine says where the avatar stands", () => {
    expect(castSlotLine(null)).toBe("No avatar yet");
    expect(castSlotLine(makeAvatar({ sheetViews: makeViews(), createdAt: "2026-10-09T10:00:00.000Z" }))).toMatch(/^Made .+ · saved to Avatars$/);
    expect(castSlotLine(makeAvatar({ sheetViews: null }))).toMatch(/needs its four views$/);
    expect(castSlotLine(draft())).toBe("Draft · saved to Avatars once its four views are made");
    expect(castSlotLine(makeAvatar({ archivedAt: "2026-10-08T00:00:00.000Z" }))).toBe("This avatar was archived. Pick another to go on.");
  });
});

describe("finishAvatar makes the one sheet (D395)", () => {
  it("makes the sheet for a face with no views yet, once", async () => {
    const d = deps([]);
    await finishAvatar(d, draft({ front: makeImage(GENERATED) }));
    expect(d.generateViews).toHaveBeenCalledTimes(1);
    expect(d.generateViews).toHaveBeenCalledWith("new");
  });

  it("makes it again when a view is missing: the views come only from a whole sheet", async () => {
    const d = deps([]);
    await finishAvatar(d, draft({ front: makeImage(GENERATED), sheetViews: { ...makeViews(), back: null } }));
    expect(d.generateViews).toHaveBeenCalledWith("new");
  });
});

describe("Make avatar shows its first step at once (testing: no loading, repeat clicks)", () => {
  it("says 'face' before it creates and links the draft, so the slot is busy from the click", async () => {
    const order: string[] = [];
    const d = deps(order);
    vi.mocked(d.onStep).mockImplementation((step) => { order.push(`step:${step}`); });
    await makeGeneratedAvatar(d, { member: meenakshi, avatar: null, instructions: "", fresh: false });
    expect(order[0]).toBe("step:face");
    expect(order[1]).toBe("create:Meenakshi");
  });
});

describe("estimateMakeCredits for the chosen model", () => {
  const images = imageModelsFrom(seededModelCatalog());
  it("is one face plus one sheet, on that model", () => {
    const gpt = "openai:gpt-image-2";
    const face = estimateAvatarImageCredits(images, seededPrice(gpt), { modelId: gpt, aspect: "3:4", referenceCount: 0 }, S)!;
    const sheet = estimateSheetCredits(images, seededPrice(gpt), gpt, S)!;
    expect(estimateMakeCredits(images, seededPrice(gpt), S, gpt)).toBe(face + sheet);
  });

  it("is null before a price is known", () => {
    expect(estimateMakeCredits(images, null, S)).toBeNull();
  });

  it("makes Visualise avatars with Nano Banana 3 by default (D690)", () => {
    expect(VISUALISE_AVATAR_MODEL_ID).toBe("gemini:gemini-nano-banana-3");
  });
});

describe("castChipStatus (D465: the chip says ready only when panels can use the avatar)", () => {
  const ready = () => readyAvatar(MEENAKSHI_AVATAR, "m");
  const uploadedNoConsent = () => readyAvatar(MEENAKSHI_AVATAR, "m", {
    front: { ...ready().front!, source: { kind: "upload", filename: "p.jpg", uploadedBy: "u", uploadedAt: "2026-10-01T00:00:00.000Z" } },
    likenessConsentAt: null,
  });

  it("is working while the maker runs, whatever the avatar", () => {
    expect(castChipStatus(null, "face")).toEqual({ label: "Making the face…", tone: "working" });
    expect(castChipStatus(ready(), "views")).toEqual({ label: "Making the views…", tone: "working" });
  });

  it("names every not-yet state", () => {
    expect(castChipStatus(null, null)).toEqual({ label: "No avatar yet", tone: "muted" });
    expect(castChipStatus(readyAvatar(MEENAKSHI_AVATAR, "m", { archivedAt: "2026-10-01T00:00:00.000Z" }), null).label).toBe("Archived");
    expect(castChipStatus(readyAvatar(MEENAKSHI_AVATAR, "m", { status: "draft" }), null).label).toBe("Needs its four views");
    expect(castChipStatus(readyAvatar(MEENAKSHI_AVATAR, "m", { sheetStale: true }), null).label).toBe("Out of date");
    expect(castChipStatus(uploadedNoConsent(), null).label).toBe("Waiting for consent");
  });

  it("is ready only when panels can use it", () => {
    expect(castChipStatus(ready(), null)).toEqual({ label: "Ready", tone: "ready" });
  });
});

describe("previewLockedReason (D465: the video preview opens once the avatar is done)", () => {
  it("locks it until the avatar is made, whichever way", () => {
    expect(previewLockedReason(null, null)).toBe("Make the avatar first.");
    expect(previewLockedReason(readyAvatar(MEENAKSHI_AVATAR, "m", { status: "draft" }), null)).toBe("Make the avatar first.");
    expect(previewLockedReason(readyAvatar(MEENAKSHI_AVATAR, "m"), "views")).toBe("Make the avatar first.");
  });

  it("opens it for a finished avatar, generated or uploaded", () => {
    expect(previewLockedReason(readyAvatar(MEENAKSHI_AVATAR, "m"), null)).toBeNull();
  });
});
