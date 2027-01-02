import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { HAPPY_WAN_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { currentPrice } from "@/lib/ai-models/pricing";
import { seededModelCatalog, withModel, withoutPrice, withPrice } from "@/lib/ai-models/test-catalog";
import { creditSettingsAt } from "@/lib/credits/units";
import { clipCredits } from "../cost";
import { CLIP_NO_RESOLUTION, CLIP_NO_SHAPE, clipPrice } from "../price";
import { ClipRefused } from "../refused";

const catalog = seededModelCatalog();
const seedance = catalog.models.find((m) => m.id === SEEDANCE_MODEL_ID)!;

describe("clipPrice", () => {
  it("takes the model's defaults, the board's seconds and the shape, and prices them as the browser does", async () => {
    const got = await clipPrice(SEEDANCE_MODEL_ID, { seconds: 18, images: 3, shape: "16:9" }, catalog);
    if (got instanceof ClipRefused) throw got;
    expect(got.params).toMatchObject({ duration: 18, ratio: "16:9", resolution: "1080p" });
    expect(got.limits).toEqual({ min: 4, max: 30 });
    expect(got.label).toBe(seedance.label);
    expect(got.maxPictures).toBe(30); // the seeded row's own limit
    const price = currentPrice(catalog, SEEDANCE_MODEL_ID, new Date())!;
    expect(got.price.id).toBe(price.id);
    expect(got.credits).toBe(clipCredits(price, creditSettingsAt(catalog, new Date()), { seconds: 18, resolution: "1080p", audioEnabled: false, images: 3 }));
    expect(got.credits).toBeGreaterThan(0);
  });

  it("makes the clip at 1080p unless another resolution is asked for, and prices what it makes (D737)", async () => {
    const at = async (resolution?: string) => {
      const got = await clipPrice(SEEDANCE_MODEL_ID, { seconds: 18, images: 2, shape: "9:16", resolution }, catalog);
      if (got instanceof ClipRefused) throw got;
      return got;
    };
    expect((await at()).params.resolution).toBe("1080p");
    expect((await at("720p")).params.resolution).toBe("720p");
    expect((await at("480p")).params.resolution).toBe("480p");
    expect((await at()).credits).toBeGreaterThan((await at("720p")).credits);
    expect((await at("720p")).credits).toBeGreaterThanOrEqual((await at("480p")).credits);
  });

  it("refuses a resolution the model does not make, and keeps the model's own when it makes no 1080p", async () => {
    const got = await clipPrice(SEEDANCE_MODEL_ID, { seconds: 18, images: 2, shape: "9:16", resolution: "4k" }, catalog);
    expect(got).toMatchObject({ message: CLIP_NO_RESOLUTION, status: 400 });
    const low = withModel(catalog, SEEDANCE_MODEL_ID, {
      params: seedance.params.map((p) => (p.name === "resolution" ? { ...p, constraints: { type: "select", options: ["480p", "720p"] } } : p)),
    });
    const own = await clipPrice(SEEDANCE_MODEL_ID, { seconds: 18, images: 2, shape: "9:16" }, low);
    if (own instanceof ClipRefused) throw own;
    expect(own.params.resolution).toBe("720p");
  });

  it("refuses a shape the model's row does not offer", async () => {
    const narrow = withModel(catalog, SEEDANCE_MODEL_ID, {
      params: seedance.params.map((p) => (p.name === "ratio" ? { ...p, constraints: { type: "select", options: ["9:16"] } } : p)),
    });
    const got = await clipPrice(SEEDANCE_MODEL_ID, { seconds: 18, images: 2, shape: "16:9" }, narrow);
    expect(got).toBeInstanceOf(ClipRefused);
    expect(got).toMatchObject({ message: CLIP_NO_SHAPE, status: 400 });
  });

  it("refuses with 409 a model that is not live, and one with no price", async () => {
    const off = await clipPrice(SEEDANCE_MODEL_ID, { seconds: 18, images: 2, shape: "9:16" }, withModel(catalog, SEEDANCE_MODEL_ID, { status: "retired" }));
    expect(off).toMatchObject({ status: 409 });
    const free = await clipPrice(SEEDANCE_MODEL_ID, { seconds: 18, images: 2, shape: "9:16" }, withoutPrice(catalog, SEEDANCE_MODEL_ID));
    expect(free).toMatchObject({ status: 409 });
  });

  it("sets the shape on aspect_ratio for HappyWan", async () => {
    const priced = withPrice(catalog, { ...currentPrice(catalog, SEEDANCE_MODEL_ID, new Date())!, id: "hw", modelId: HAPPY_WAN_MODEL_ID });
    const got = await clipPrice(HAPPY_WAN_MODEL_ID, { seconds: 18, images: 2, shape: "16:9" }, priced);
    if (got instanceof ClipRefused) throw got;
    expect(got.params).toMatchObject({ duration: 18, aspect_ratio: "16:9" });
    expect(got.params).not.toHaveProperty("ratio");
    expect(got.limits).toEqual({ min: 2, max: 45 });
  });
});
