import { describe, it, expect } from "vitest";
import {
  avatarImageParams, seedanceFaceModelLabel, avatarWorksWith, buildAvatarFrontPrompt, estimateSheetCredits,
  buildAvatarLookEditPrompt, estimateLookEditCredits, sheetModelFor,
  estimateAvatarImageCostUsd, estimateAvatarImageCredits, groupCandidatesByBatch,
  imageModelWorksWith, isSeedanceFaceModel, listSentence, mergeCandidates,
} from "../generation";
import {
  AVATAR_DEFAULT_SHEET_MODEL_ID, AVATAR_FRAMING_CLAUSE, AVATAR_FRONT_ASPECT,
  AVATAR_SHEET_ASPECT, SEEDANCE_FACE_MODEL_ID,
} from "../constants";
import { seededPrice } from "@/lib/ai-models/test-prices";
import { seededModelCatalog, seededSettingsRow, withModel } from "@/lib/ai-models/test-catalog";
import { imageModelsFrom, paramDefaults } from "@/lib/ai-models/model-lists";

import { GENERATED, makeAvatar, makeImage } from "./fixtures";
import type { AvatarCandidate } from "../schema";

const S = seededSettingsRow();

const images = imageModelsFrom(seededModelCatalog());

describe("avatar image helpers read the catalog's list", () => {
  it("avatarImageParams: the model's catalog defaults with the aspect forced; null when unknown", () => {
    const id = "gemini:gemini-3-pro-image";
    expect(avatarImageParams(images, id, "16:9")).toEqual({ ...paramDefaults(images.get(id)!.params), aspect_ratio: "16:9" });
    expect(avatarImageParams(images, "nope:nope", "16:9")).toBeNull();
  });

  it("seedanceFaceModelLabel: the catalog's label", () => {
    const renamed = imageModelsFrom(withModel(seededModelCatalog(), SEEDANCE_FACE_MODEL_ID, { label: "Renamed" }));
    expect(seedanceFaceModelLabel(renamed)).toBe("Renamed");
  });
});

describe("buildAvatarFrontPrompt", () => {
  it("states who the person is first, then the description, the style and the fixed framing", () => {
    const prompt = buildAvatarFrontPrompt({
      description: "  Runs a small bakery, flour on her apron.  ",
      attributes: { gender: "Female", age: "25–34" },
      styleId: "photoreal",
    });
    // D395: identity leads, so nothing later in the description can override it.
    expect(prompt.startsWith("Subject: Female, aged 25–34.")).toBe(true);
    expect(prompt).toContain("Runs a small bakery, flour on her apron.");
    expect(prompt).toContain("Photorealistic");
    expect(prompt.endsWith(AVATAR_FRAMING_CLAUSE)).toBe(true);
  });

  it("adds nothing for attributes that were not chosen", () => {
    const prompt = buildAvatarFrontPrompt({ description: "A chef.", attributes: {}, styleId: "3d" });
    expect(prompt.startsWith("A chef.")).toBe(true);
    expect(prompt).not.toContain("Subject");
    expect(prompt).not.toContain("aged");
    expect(prompt).not.toContain("undefined");
  });
});

describe("estimateSheetCredits (D395)", () => {
  it("is one 16:9 image with the front as its reference, whatever it holds", () => {
    expect(estimateSheetCredits(images, seededPrice("gemini:gemini-3.1-flash-image"), "gemini:gemini-3.1-flash-image", S)).toBe(estimateAvatarImageCredits(images, seededPrice("gemini:gemini-3.1-flash-image"), {
      modelId: "gemini:gemini-3.1-flash-image", aspect: AVATAR_SHEET_ASPECT, referenceCount: 1,
    }, S));
    expect(estimateSheetCredits(images, seededPrice("gemini:gemini-3.1-flash-image"), "gemini:gemini-3.1-flash-image", S)).toBeGreaterThan(0);
    expect(estimateSheetCredits(images, null, "nope:none", S)).toBeNull();
  });
});

describe("sheetModelFor — the Profile sheet uses the look's model", () => {
  const seedream = { ...GENERATED, modelId: SEEDANCE_FACE_MODEL_ID };

  it("is the model the look was generated with, while it is live", () => {
    expect(sheetModelFor(images, makeImage(seedream))).toBe(SEEDANCE_FACE_MODEL_ID);
  });

  it("falls back to the sheet default for an uploaded photo or no look", () => {
    expect(sheetModelFor(images, makeImage())).toBe(AVATAR_DEFAULT_SHEET_MODEL_ID);
    expect(sheetModelFor(images, null)).toBe(AVATAR_DEFAULT_SHEET_MODEL_ID);
  });

  it("falls back to the sheet default when the look's model is no longer live", () => {
    const hidden = imageModelsFrom(withModel(seededModelCatalog(), SEEDANCE_FACE_MODEL_ID, { status: "hidden" }));
    expect(sheetModelFor(hidden, makeImage(seedream))).toBe(AVATAR_DEFAULT_SHEET_MODEL_ID);
  });
});

describe("changing the look (D651)", () => {
  it("keeps the person and the framing, and changes only what the operator says", () => {
    const prompt = buildAvatarLookEditPrompt("  The saree is royal blue with a gold border.  ");
    expect(prompt).toContain("keep the same face, hair, skin tone, build, age and expression");
    expect(prompt).toContain("Change only this: The saree is royal blue with a gold border.");
    expect(prompt.endsWith(AVATAR_FRAMING_CLAUSE)).toBe(true);
  });

  it("costs one front-shaped image with the current front as its reference", () => {
    const nb = "gemini:gemini-3.1-flash-image";
    expect(estimateLookEditCredits(images, seededPrice(nb), nb, S)).toBe(estimateAvatarImageCredits(images, seededPrice(nb), {
      modelId: nb, aspect: AVATAR_FRONT_ASPECT, referenceCount: 1,
    }, S));
    expect(estimateLookEditCredits(images, null, "nope:none", S)).toBeNull();
  });
});

describe("avatarImageParams", () => {
  it("uses the model's defaults with the aspect ratio forced", () => {
    const params = avatarImageParams(images, SEEDANCE_FACE_MODEL_ID, AVATAR_FRONT_ASPECT);
    expect(params).toMatchObject({ aspect_ratio: "3:4" });
    expect(params).toHaveProperty("image_size");
  });

  it("is null for a model that is not in the registry", () => {
    expect(avatarImageParams(images, "nope:none", AVATAR_FRONT_ASPECT)).toBeNull();
  });
});

describe("estimates", () => {
  it("prices a Seedream front at its flat per-image rate, in credits", () => {
    const usd = estimateAvatarImageCostUsd(images, seededPrice(SEEDANCE_FACE_MODEL_ID), {
      modelId: SEEDANCE_FACE_MODEL_ID, aspect: AVATAR_FRONT_ASPECT, referenceCount: 0,
    });
    expect(usd).toBeCloseTo(0.035, 5);
    expect(estimateAvatarImageCredits(images, seededPrice(SEEDANCE_FACE_MODEL_ID), {
      modelId: SEEDANCE_FACE_MODEL_ID, aspect: AVATAR_FRONT_ASPECT, referenceCount: 0,
    }, S)).toBe(35);
  });

  it("prices a sheet with one reference image above zero", () => {
    const credits = estimateAvatarImageCredits(images, seededPrice(AVATAR_DEFAULT_SHEET_MODEL_ID), {
      modelId: AVATAR_DEFAULT_SHEET_MODEL_ID, aspect: AVATAR_SHEET_ASPECT, referenceCount: 1,
    }, S);
    expect(credits).toBeGreaterThan(0);
  });

  it("is null for an unknown model, so the caller can fail closed", () => {
    expect(estimateAvatarImageCredits(images, null, { modelId: "nope:none", aspect: "3:4", referenceCount: 0 }, S)).toBeNull();
  });
});

it("is null before a price is known", () => {
  expect(estimateAvatarImageCredits(images, null, { modelId: "gemini:gemini-3-pro-image", aspect: "1:1", referenceCount: 0 }, S)).toBeNull();
});

describe("isSeedanceFaceModel", () => {
  it("is true only for the one model Seedance accepts", () => {
    expect(isSeedanceFaceModel(SEEDANCE_FACE_MODEL_ID)).toBe(true);
    expect(isSeedanceFaceModel("seedream:seedream-5-0-pro")).toBe(false);
    expect(isSeedanceFaceModel("gemini:gemini-3-pro-image")).toBe(false);
  });
});

const cand = (over: Partial<AvatarCandidate>): AvatarCandidate => ({
  generationId: "g1", batchId: "b1", url: "u1", modelId: SEEDANCE_FACE_MODEL_ID,
  createdAt: "2026-09-30T10:00:00.000Z", width: 3, height: 4, sizeBytes: 1, ...over,
});

describe("mergeCandidates", () => {
  it("adds new images, keeps one copy of a repeated one, newest first", () => {
    const a = cand({ generationId: "g1", createdAt: "2026-09-30T10:00:00.000Z" });
    const b = cand({ generationId: "g2", createdAt: "2026-09-30T10:05:00.000Z" });
    expect(mergeCandidates([a], [b, a]).map((c) => c.generationId)).toEqual(["g2", "g1"]);
  });
});

describe("groupCandidatesByBatch", () => {
  it("groups by batch, newest batch first, and counts images still generating", () => {
    const batches = groupCandidatesByBatch(
      [
        cand({ generationId: "g1", batchId: "old", createdAt: "2026-09-30T10:00:00.000Z" }),
        cand({ generationId: "g2", batchId: "new", createdAt: "2026-09-30T10:05:00.000Z" }),
      ],
      [{ key: "new-1", batchId: "new", modelId: SEEDANCE_FACE_MODEL_ID }],
    );
    expect(batches.map((b) => b.batchId)).toEqual(["new", "old"]);
    expect(batches[0]).toMatchObject({ pendingCount: 1, createdAt: "2026-09-30T10:05:00.000Z" });
    expect(batches[0].candidates).toHaveLength(1);
  });

  it("shows a batch that has only placeholders so far, ahead of finished ones", () => {
    const batches = groupCandidatesByBatch(
      [cand({ generationId: "g1", batchId: "old" })],
      [{ key: "p-0", batchId: "fresh", modelId: "gemini:gemini-3-pro-image" }],
    );
    expect(batches[0]).toMatchObject({
      batchId: "fresh", modelId: "gemini:gemini-3-pro-image", createdAt: null, pendingCount: 1,
    });
  });

  it("gives an image with no batch a group of its own", () => {
    const batches = groupCandidatesByBatch([cand({ generationId: "solo", batchId: null })], []);
    expect(batches).toHaveLength(1);
    expect(batches[0].candidates[0].generationId).toBe("solo");
  });
});

// D297 — which video models an avatar can be used with, by its face (spec §8).
describe("avatarWorksWith", () => {
  // GENERATED is typed as the AvatarImageSource union, so a spread needs the kind narrowed first.
  const otherModel = GENERATED.kind === "generated"
    ? { ...GENERATED, modelId: "gemini:gemini-3-pro-image" }
    : GENERATED;

  it("a Seedream face works with every model, Seedance included", () => {
    expect(avatarWorksWith(makeAvatar({ front: makeImage(GENERATED) })))
      .toEqual(["Seedance", "Gemini Omni", "Kling", "Veo"]);
  });
  it("a face from any other image model drops Seedance", () => {
    expect(avatarWorksWith(makeAvatar({ front: makeImage(otherModel) })))
      .toEqual(["Gemini Omni", "Kling", "Veo"]);
  });
  it("a real person's photo works on Gemini Omni and Kling — Seedance refuses it, Veo may", () => {
    expect(avatarWorksWith(makeAvatar())).toEqual(["Gemini Omni", "Kling"]);
  });
  it("names nothing before there is a front image", () => {
    expect(avatarWorksWith(makeAvatar({ front: null }))).toEqual([]);
  });
});

describe("imageModelWorksWith", () => {
  it("says, while the model is being chosen, what its faces will work with", () => {
    expect(imageModelWorksWith(SEEDANCE_FACE_MODEL_ID)).toContain("Seedance");
    expect(imageModelWorksWith("gemini:gemini-3-pro-image")).not.toContain("Seedance");
  });
});

describe("listSentence", () => {
  it("joins with commas and a final 'and'", () => {
    expect(listSentence([])).toBe("");
    expect(listSentence(["A"])).toBe("A");
    expect(listSentence(["A", "B"])).toBe("A and B");
    expect(listSentence(["A", "B", "C", "D"])).toBe("A, B, C and D");
  });
});

describe("a face drawn beside a relative's (D471)", () => {
  const base = { description: "A 26-year-old South Asian man.", attributes: { gender: "Male" }, styleId: "photoreal" as const };

  it("names each reference by what the person is to this one, and asks for a likeness, never a copy", () => {
    const prompt = buildAvatarFrontPrompt({ ...base, relatives: ["mother"] });
    expect(prompt).toContain("Family: reference image 1 is this person's mother.");
    expect(prompt).toContain("A different person with their own face, never a copy.");
    expect(prompt).toContain("not its clothes, pose, background, framing or style");
    expect(prompt.indexOf("Family:")).toBeGreaterThan(prompt.indexOf("A 26-year-old"));
  });

  it("says nothing of family without a relative", () => {
    expect(buildAvatarFrontPrompt(base)).not.toContain("Family:");
  });
});

it("is null before the credit settings are known (D571)", () => {
  expect(estimateAvatarImageCredits(images, seededPrice(SEEDANCE_FACE_MODEL_ID), {
    modelId: SEEDANCE_FACE_MODEL_ID, aspect: AVATAR_FRONT_ASPECT, referenceCount: 0,
  }, null)).toBeNull();
});
