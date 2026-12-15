import { describe, it, expect, vi } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/gemini/server", () => ({ createGemini: () => ({}) }));

import {
  NANO_BANANA_3_MODEL_ID, NANO_BANANA_3_SEED_HEADER, NANO_BANANA_3_PRICE_HEADER, nanoBanana3ModelRows, nanoBanana3PriceRows,
} from "../seeds/nano-banana-3";
import { seedSql } from "../seed";
import { priceSql } from "../price-sql";
import { parseAiModelRow, parseAiModelPriceRow } from "../schema";
import { imageEstimateUsd } from "../image-price";
import { imageAdapters } from "@/lib/image-gen/adapters";

const drift = (file: string, sql: string) => {
  const path = resolve(process.cwd(), "supabase/migrations", file);
  if (process.env.UPDATE_SEED === "1") writeFileSync(path, sql);
  expect(existsSync(path), "run with UPDATE_SEED=1 to write it").toBe(true);
  expect(readFileSync(path, "utf8").replace(/\r\n/g, "\n")).toBe(sql);
};

describe("Nano Banana 3 (D628)", () => {
  it("is one live image row that passes the catalog's check and names the provider's model", () => {
    const rows = nanoBanana3ModelRows();
    expect(rows.map((r) => r.id)).toEqual([NANO_BANANA_3_MODEL_ID]);
    const model = parseAiModelRow({ ...rows[0], description: null, updated_at: "x" });
    expect(model).toMatchObject({ kind: "image", status: "live", providerModelId: "gemini-nano-banana-3" });
  });

  // A live image model with no adapter cannot run (D569).
  it("has an adapter this build can run", () => {
    expect(imageAdapters[nanoBanana3ModelRows()[0].adapter_key]).toBeTypeOf("function");
  });

  it("offers 1K, 2K and 4K, and every one of them is priced", () => {
    const sizes = nanoBanana3ModelRows()[0].params.find((p) => p.name === "image_size")!;
    expect(sizes.constraints).toMatchObject({ options: ["1K", "2K", "4K"] });
    const row = nanoBanana3PriceRows()[0];
    const price = parseAiModelPriceRow({ id: "x", ...row })!;
    expect(price).not.toBeNull();
    const at = (imageSize: string) => imageEstimateUsd(price, { modelId: NANO_BANANA_3_MODEL_ID, imageSize, referenceCount: 0 });
    expect(at("1K")).toBeCloseTo(0.0336 + (180 * 1.5) / 1e6 + (1000 * 7.5) / 1e6, 10);
    expect(at("2K")).toBeCloseTo(0.0504 + (180 * 1.5) / 1e6 + (1000 * 7.5) / 1e6, 10);
    expect(at("4K")).toBeCloseTo(0.113 + (180 * 1.5) / 1e6 + (1000 * 7.5) / 1e6, 10);
    expect(at("8K")).toBeNull();
  });

  it("0113 and 0114 match the builders", () => {
    drift("0113_ai_nano_banana_3_model.sql", seedSql(nanoBanana3ModelRows(), NANO_BANANA_3_SEED_HEADER));
    drift("0114_ai_nano_banana_3_price.sql", priceSql(nanoBanana3PriceRows(), NANO_BANANA_3_PRICE_HEADER));
  });
});
