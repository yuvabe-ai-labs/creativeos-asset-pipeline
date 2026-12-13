import { describe, it, expect, vi } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("server-only", () => ({}));
const openaiGenerate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/openai/server", () => ({ createOpenAI: () => ({ images: { generate: openaiGenerate, edit: openaiGenerate } }) }));
vi.mock("@/lib/gemini/server", () => ({ createGemini: () => ({}) }));

import {
  GPT_IMAGE_26_SEED_HEADER, GPT_IMAGE_26_PRICE_HEADER, GPT_IMAGE_QUALITIES, GPT_IMAGE_SIZES,
  gptImage26ModelRows, gptImage26PriceRows, gptImageOutputTokens,
} from "../seeds/gpt-image-2-6";
import { seedSql } from "../seed";
import { priceSql } from "../price-sql";
import { parseAiModelRow, parseAiModelPriceRow } from "../schema";
import { imageEstimateUsd } from "../image-price";
import { lineFor } from "../pricing";
import { seededPrice } from "../test-prices";
import { imageAdapters } from "@/lib/image-gen/adapters";
import { toImageClientSpec } from "../to-spec";

const drift = (file: string, sql: string) => {
  const path = resolve(process.cwd(), "supabase/migrations", file);
  if (process.env.UPDATE_SEED === "1") writeFileSync(path, sql);
  expect(existsSync(path), "run with UPDATE_SEED=1 to write it").toBe(true);
  expect(readFileSync(path, "utf8").replace(/\r\n/g, "\n")).toBe(sql);
};

describe("GPT Image 2.6 Sunburst and Flare (D641)", () => {
  it("are two live image rows that pass the catalog's check and name the provider's model", () => {
    const rows = gptImage26ModelRows();
    expect(rows.map((r) => r.provider_model_id)).toEqual(["gpt-image-2.6-sunburst", "gpt-image-2.6-flare"]);
    for (const r of rows) {
      expect(parseAiModelRow({ ...r, description: null, updated_at: "x" }), r.id).toMatchObject({ kind: "image", status: "live" });
    }
  });

  // A live image model with no adapter cannot run (D569).
  it("each has an adapter this build can run", () => {
    for (const r of gptImage26ModelRows()) expect(imageAdapters[r.adapter_key], r.id).toBeTypeOf("function");
  });

  it("sends complexity to OpenAI when it is set", async () => {
    openaiGenerate.mockRejectedValueOnce(new Error("stop"));
    const row = gptImage26ModelRows()[1];
    const model = parseAiModelRow({ ...row, description: null, updated_at: "x" })!;
    await expect(imageAdapters[row.adapter_key](
      { prompt: "A mug", referenceUrls: [], params: { aspect_ratio: "1:1", quality: "low", complexity: "low" } },
      { spec: toImageClientSpec(model), providerModelId: model.providerModelId! },
    )).rejects.toThrow("stop");
    expect(openaiGenerate.mock.calls[0][0]).toMatchObject({ model: "gpt-image-2.6-flare", quality: "low", complexity: "low" });
  });

  // The formula is OpenAI's calculator. Checked against the 2.5 table 0078 holds, which was
  // measured from live generations (D365): the same formula must give the same prices.
  it("the calculator's formula reproduces GPT Image 2.5's measured prices", () => {
    const measured = seededPrice("openai:gpt-image-2.5-flare");
    for (const quality of GPT_IMAGE_QUALITIES) {
      for (const size of GPT_IMAGE_SIZES) {
        const [w, h] = size.split("x").map(Number);
        const line = lineFor(measured, "output_image", { quality, size })!;
        expect(gptImageOutputTokens("gpt-image-2.5", w, h, quality) * 30e-6, `${quality} ${size}`).toBeCloseTo(line.unit_usd, 4);
      }
    }
  });

  it("matches the calculator's own example: 824 tokens, $0.02472, for a low 1024x1024 image", () => {
    expect(gptImageOutputTokens("gpt-image-2.6", 1024, 1024, "low")).toBe(824);
    const price = parseAiModelPriceRow({ id: "x", ...gptImage26PriceRows()[0] })!;
    expect(lineFor(price, "output_image", { quality: "low", size: "1024x1024" })!.unit_usd).toBe(0.0247);
  });

  it("prices every quality and aspect ratio it offers, auto included", () => {
    const [row] = gptImage26ModelRows();
    const options = (name: string) => {
      const c = row.params.find((p) => p.name === name)!.constraints;
      return c.type === "select" ? (c.options as string[]) : [];
    };
    for (const p of gptImage26PriceRows()) {
      const price = parseAiModelPriceRow({ id: "x", ...p })!;
      expect(price).not.toBeNull();
      for (const quality of options("quality"))
        for (const aspectRatio of options("aspect_ratio"))
          expect(imageEstimateUsd(price, { modelId: p.model_id, quality, aspectRatio, referenceCount: 1 }), `${quality} ${aspectRatio}`).not.toBeNull();
    }
  });

  it("0117 and 0118 match the builders", () => {
    drift("0117_ai_gpt_image_2_6_models.sql", seedSql(gptImage26ModelRows(), GPT_IMAGE_26_SEED_HEADER));
    drift("0118_ai_gpt_image_2_6_prices.sql", priceSql(gptImage26PriceRows(), GPT_IMAGE_26_PRICE_HEADER));
  });
});
