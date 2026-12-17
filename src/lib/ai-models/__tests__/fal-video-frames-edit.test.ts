import { describe, it, expect, vi } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("server-only", () => ({}));

import {
  FAL_EDIT_PRICE_HEADER, FAL_FRAMES_EDIT_HEADER, falEditPriceRows, falFramesEditUpdates, rowUpdateSql,
} from "../seeds/fal-video-frames-edit";
import { falVideoPriceRows } from "../seeds/fal-video-models";
import { priceSql } from "../price-sql";
import { parseAiModelPriceRow } from "../schema";
import { videoChargeUsd, videoEstimateUsd } from "../video-price";
import { seededModelCatalog, seededSettingsRow, withModel } from "../test-catalog";
import { videoModelsFrom } from "../model-lists";
import { GEMINI_OMNI_12_MODEL_ID, H3_MAX_MODEL_ID, HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID, KLING_4_MODEL_ID } from "../model-ids";
import { areFramesAndRefsExclusive } from "@/lib/video-gen/constraints";
import { buildHappyWanRequest } from "@/lib/video-gen/providers/happy-wan";
import { buildKlingFalRequest } from "@/lib/video-gen/providers/kling-fal";
import { composeVideoEditPrompt } from "@/lib/video-edit/prompt";
import {
  editResolutionForTake, firstOfferedEditModel, videoEditEstimateCredits, videoEditLimitsFor, videoEditModelIds, videoEditTakeRefusal,
} from "@/lib/video-edit/record";

const drift = (file: string, sql: string) => {
  const path = resolve(process.cwd(), "supabase/migrations", file);
  if (process.env.UPDATE_SEED === "1") writeFileSync(path, sql);
  expect(existsSync(path), "run with UPDATE_SEED=1 to write it").toBe(true);
  expect(readFileSync(path, "utf8").replace(/\r\n/g, "\n")).toBe(sql);
};

const price = (modelId: string) => parseAiModelPriceRow({ id: "x", ...falEditPriceRows().find((r) => r.model_id === modelId)! })!;
const videos = videoModelsFrom(seededModelCatalog());
const REFERENCE_ENDPOINT = "alibaba/happy-wan/reference-to-video";
const PRIME_ENDPOINT = "alibaba/happy-wan/prime/reference-to-video";
const TAKE = "https://x.test/take.mp4";

describe("migrations 0122 and 0123 (D651)", () => {
  it("match their builders", () => {
    drift("0122_ai_fal_video_edit_prices.sql", priceSql(falEditPriceRows(), FAL_EDIT_PRICE_HEADER));
    drift("0123_ai_fal_video_frames_edit.sql", rowUpdateSql(falFramesEditUpdates(), FAL_FRAMES_EDIT_HEADER));
  });

  it("the new price rows keep every generation price and add one for each resolution an edit offers", () => {
    for (const update of falFramesEditUpdates()) {
      const before = falVideoPriceRows().find((r) => r.model_id === update.id)!;
      const after = falEditPriceRows().find((r) => r.model_id === update.id)!;
      expect(after.lines).toEqual(expect.arrayContaining(before.lines));
      expect(Date.parse(after.effective_from)).toBeGreaterThan(Date.parse(before.effective_from));
      const offered = after.lines.filter((l) => l.meter === "edit_second").map((l) => l.when?.resolution);
      expect(offered).toEqual(update.capabilities.videoEdit!.resolutions);
    }
  });
});

describe("HappyWan's three endpoints (D651)", () => {
  it("frames go to image-to-video and follow the frame's shape", () => {
    expect(buildHappyWanRequest(PRIME_ENDPOINT, {
      prompt: "The lid opens.", startFrameUrl: "https://x.test/s.png", endFrameUrl: "https://x.test/e.png", referenceUrls: [],
      params: { duration: 6, resolution: "1080p", aspect_ratio: "9:16", audio: "native" },
    })).toEqual({
      endpoint: "alibaba/happy-wan/prime/image-to-video",
      body: {
        prompt: "The lid opens.", start_image_url: "https://x.test/s.png", end_image_url: "https://x.test/e.png",
        duration: 6, resolution: "1080p", aspect_ratio: "adaptive", audio: true,
      },
      durationSeconds: 6,
    });
  });

  it("a take goes to edit-video with its references, and no duration or shape", () => {
    expect(buildHappyWanRequest(REFERENCE_ENDPOINT, {
      prompt: "Edit Video 1: warmer light", editVideoUrl: TAKE, referenceUrls: ["https://x.test/a.png"],
      params: { durationSeconds: 8, resolution: "720p" },
    })).toEqual({
      endpoint: "alibaba/happy-wan/edit-video",
      body: {
        prompt: "Edit Video 1: warmer light", video_url: TAKE, reference_image_urls: ["https://x.test/a.png"], resolution: "720p", audio: true,
      },
      durationSeconds: 8,
    });
    expect(buildHappyWanRequest(REFERENCE_ENDPOINT, {
      prompt: "p", editVideoUrl: TAKE, referenceUrls: [], params: { durationSeconds: 8, audio: "off" },
    }).body.audio).toBe(false);
    expect(() => buildHappyWanRequest(REFERENCE_ENDPOINT, { prompt: "p", editVideoUrl: TAKE, referenceUrls: [], params: {} }))
      .toThrow(/no recorded take length/);
  });

  it("the catalog makes frames and references an either/or choice", () => {
    for (const id of [HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID]) {
      const spec = videos.get(id)!;
      expect(spec.imageInputs).toEqual({ startFrame: true, endFrame: true, maxReferenceImages: 50 });
      expect(areFramesAndRefsExclusive(spec.rules)).toBe(true);
    }
    expect(areFramesAndRefsExclusive(videos.get(KLING_4_MODEL_ID)!.rules)).toBe(false);
  });
});

describe("Kling 4.0's edit (D651)", () => {
  it("sends the take and the references, keeps the take's sound, and follows its length and shape", () => {
    const r = buildKlingFalRequest("kling-4-0", {
      prompt: "Edit @Video1: swap the jar for @Image1", editVideoUrl: TAKE, referenceUrls: ["https://x.test/a.png"],
      params: { durationSeconds: 8, resolution: "1080p" },
    });
    expect(r).toEqual({
      endpoint: "kling/v4/video-to-video/edit",
      body: {
        prompt: "Edit @Video1: swap the jar for @Image1", video_url: TAKE, image_urls: ["https://x.test/a.png"], resolution: "1080p", keep_audio: true,
      },
      durationSeconds: 8,
    });
  });
});

describe("what an edit costs (D651)", () => {
  it("reserves and charges the source and the result, as fal bills them", () => {
    // 5 s at 720p: HappyWan 10 s x $0.10; Prime 5 x $0.14 + 5 x $0.084; Kling 10 s x $0.094.
    for (const [id, usd] of [[HAPPY_WAN_MODEL_ID, 1.0], [HAPPY_WAN_PRIME_MODEL_ID, 1.12], [KLING_4_MODEL_ID, 0.94]] as const) {
      const run = { durationSeconds: 5, audioEnabled: true, resolution: "720p" };
      expect(videoEstimateUsd(price(id), { ...run, images: 2, editInputSeconds: 5 }), id).toBeCloseTo(usd, 10);
      const charge = videoChargeUsd(price(id), { ...run, usage: null, edit: true })!;
      expect(charge.usd, id).toBeCloseTo(usd, 10);
      expect(charge.meters).toEqual({ edit_second: 5 });
      // A generation on the same row is still charged its own rate.
      expect(videoChargeUsd(price(id), { ...run, usage: null })!.usd).toBeLessThan(usd);
    }
  });

  it("has no estimate before the edit price is in the catalog, rather than the cheaper generation price", () => {
    const old = parseAiModelPriceRow({ id: "x", ...falVideoPriceRows().find((r) => r.model_id === HAPPY_WAN_MODEL_ID)! })!;
    expect(videoEditEstimateCredits(old, 5, "720p", 0, seededSettingsRow())).toBeNull();
    expect(videoEditEstimateCredits(price(HAPPY_WAN_MODEL_ID), 5, "720p", 0, seededSettingsRow())).toBeGreaterThan(0);
  });
});

describe("the Edit video tab's models (D651)", () => {
  it("offers Kling 4.0 and HappyWan once their rows say they edit; H3 Max never", () => {
    expect(videoEditModelIds(videos)).toEqual(expect.arrayContaining([KLING_4_MODEL_ID, HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID]));
    expect(videoEditModelIds(videos)).not.toContain(H3_MAX_MODEL_ID);
    const catalog = seededModelCatalog();
    const caps = { ...catalog.models.find((m) => m.id === KLING_4_MODEL_ID)!.capabilities, videoEdit: undefined };
    expect(videoEditModelIds(videoModelsFrom(withModel(catalog, KLING_4_MODEL_ID, { capabilities: caps })))).not.toContain(KLING_4_MODEL_ID);
  });

  it("starts on the take's own model when it edits, on Omni otherwise", () => {
    expect(firstOfferedEditModel(videos, HAPPY_WAN_MODEL_ID)).toBe(HAPPY_WAN_MODEL_ID);
    expect(firstOfferedEditModel(videos, KLING_4_MODEL_ID)).toBe(KLING_4_MODEL_ID);
    expect(firstOfferedEditModel(videos, "seedance:seedance-2-5")).toBe(GEMINI_OMNI_12_MODEL_ID);
    expect(firstOfferedEditModel(videos, null)).toBe(GEMINI_OMNI_12_MODEL_ID);
  });

  it("keeps each model to the takes and resolutions it accepts", () => {
    const refusal = (durationSeconds: number, resolution: unknown) => videoEditTakeRefusal(videos, KLING_4_MODEL_ID, { durationSeconds, resolution });
    expect(refusal(5, "720p")).toBeNull();
    expect(refusal(5, undefined)).toBeNull();
    expect(refusal(2, "720p")).toBe("Kling 4.0 edits takes of 3 seconds or longer.");
    expect(refusal(31, "720p")).toBe("Kling 4.0 edits takes up to 30 seconds.");
    expect(refusal(5, "480p")).toMatch(/too small for Kling 4\.0/);
    expect(videoEditTakeRefusal(videos, HAPPY_WAN_MODEL_ID, { durationSeconds: 40, resolution: "480p" })).toBeNull();
    const { resolutions } = videoEditLimitsFor(videos, HAPPY_WAN_MODEL_ID);
    expect(resolutions).toEqual(["480p", "720p", "1080p"]);
    expect(editResolutionForTake("480p", resolutions)).toBe("480p");
    expect(editResolutionForTake("4k", resolutions)).toBe("1080p");
  });

  it("names the take and the images the way each model reads them", () => {
    const a = { instruction: "Swap the jar for @[Image: pack](n1).", references: [{ id: "n1", label: "the oats pack" }] };
    expect(composeVideoEditPrompt({ ...a, modelId: KLING_4_MODEL_ID })).toBe(
      "Edit @Video1: Swap the jar for the oats pack (@Image1).\n\n@Image1 shows the oats pack.\n\nKeep everything else in @Video1 the same.",
    );
    expect(composeVideoEditPrompt({ ...a, modelId: HAPPY_WAN_PRIME_MODEL_ID })).toBe(
      "Edit Video 1: Swap the jar for the oats pack (Image 1).\n\nImage 1 shows the oats pack.\n\nKeep everything else in Video 1 the same.",
    );
    expect(composeVideoEditPrompt({ ...a, modelId: GEMINI_OMNI_12_MODEL_ID })).toBe(composeVideoEditPrompt(a));
  });
});
