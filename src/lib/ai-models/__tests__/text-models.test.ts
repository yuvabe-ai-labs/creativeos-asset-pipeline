import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { TEXT_MODEL_IDS, APIFY_MODEL_ID, textModelRows, TEXT_SEED_HEADER, LUNA_MODEL_ID, LUNA_SEED_HEADER, lunaModelRows } from "../text-models";
import { textPriceRows, TEXT_PRICE_HEADER, lunaPriceRows, LUNA_PRICE_HEADER } from "../seeds/text-price-rows";
import { MULTISHOT_AUTHORING_MODEL } from "@/prompts/video-prompt-shared";
import { seedSql } from "../seed";
import { priceSql } from "../price-sql";
import { seededPrice } from "../test-prices";
import { parseAiModelRow, parseAiModelPriceRow } from "../schema";

const drift = (file: string, sql: string) => {
  const path = resolve(process.cwd(), "supabase/migrations", file);
  if (process.env.UPDATE_SEED === "1") writeFileSync(path, sql);
  expect(existsSync(path), "run with UPDATE_SEED=1 to write it").toBe(true);
  expect(readFileSync(path, "utf8").replace(/\r\n/g, "\n")).toBe(sql);
};

describe("text and scrape models", () => {
  it("one live row per id, each passing the catalog's check", () => {
    const rows = textModelRows();
    expect(rows.map((r) => r.id).sort()).toEqual([...TEXT_MODEL_IDS, APIFY_MODEL_ID].sort());
    for (const r of rows) expect(parseAiModelRow({ ...r, description: null, provider_model_id: null, updated_at: "x" }), r.id).not.toBeNull();
  });
  it("every model has a price; text rows price input, cached input and output; Apify prices usd", () => {
    const prices = textPriceRows();
    for (const id of TEXT_MODEL_IDS) {
      const rows = prices.filter((x) => x.model_id === id);
      expect(rows.length, id).toBeGreaterThan(0);
      for (const p of rows) {
        expect(parseAiModelPriceRow({ id: "x", ...p }), id).not.toBeNull();
        expect(p.lines.map((l) => l.meter).sort(), id).toEqual(["cached_input_token", "input_token", "text_output_token"]);
        expect(p.source_url, id).toMatch(/^https:\/\//);
      }
    }
    expect(prices.find((x) => x.model_id === APIFY_MODEL_ID)!.lines).toEqual([{ meter: "usd", unit_usd: 1 }]);
  });
  it("Gemini 3.8 Flash is priced at its introductory rate until 2027-01-01, then at the full rate", () => {
    const rates = (at: string) => seededPrice("gemini:gemini-3.8-flash", new Date(at)).lines.map((l) => [l.meter, l.unit_usd]);
    const intro = [["input_token", 7.5e-7], ["cached_input_token", 7.5e-8], ["text_output_token", 3.75e-6]];
    const full = [["input_token", 1.5e-6], ["cached_input_token", 1.5e-7], ["text_output_token", 7.5e-6]];
    expect(rates("2026-12-31T23:59:59Z")).toEqual(intro);
    expect(rates("2027-01-01T00:00:00Z")).toEqual(full);
    expect(rates("2027-06-01T00:00:00Z")).toEqual(full);
  });
  it("0082 and 0083 match the builders", () => {
    drift("0082_ai_text_models.sql", seedSql(textModelRows(), TEXT_SEED_HEADER));
    drift("0083_ai_text_prices.sql", priceSql(textPriceRows(), TEXT_PRICE_HEADER));
  });
});

// D618 — a model added after the 0082/0083 seeds gets its own migrations.
describe("GPT-6 Luna (D618)", () => {
  it("is one live text row that passes the catalog's check", () => {
    const rows = lunaModelRows();
    expect(rows.map((r) => r.id)).toEqual([LUNA_MODEL_ID]);
    expect(parseAiModelRow({ ...rows[0], description: null, provider_model_id: null, updated_at: "x" })).not.toBeNull();
    expect(rows[0]).toMatchObject({ kind: "text", provider: "openai", status: "live", adapter_key: "text:openai" });
  });

  it("is priced at its published token rates", () => {
    const [p] = lunaPriceRows();
    expect(parseAiModelPriceRow({ id: "x", ...p })).not.toBeNull();
    expect(p.lines.map((l) => [l.meter, l.unit_usd])).toEqual([["input_token", 1e-7], ["cached_input_token", 1e-8], ["text_output_token", 5e-7]]);
  });

  it("0110 and 0111 match the builders", () => {
    drift("0110_ai_luna_model.sql", seedSql(lunaModelRows(), LUNA_SEED_HEADER));
    drift("0111_ai_luna_price.sql", priceSql(lunaPriceRows(), LUNA_PRICE_HEADER));
  });

  // Switching a writer's model is a model integration: the model needs a catalog row and a price,
  // in the same change. This fails the moment MULTISHOT_AUTHORING_MODEL names an unregistered model.
  it("the multishot writer's model is registered and priced", () => {
    const id = `openai:${MULTISHOT_AUTHORING_MODEL}`;
    const registered = [...textModelRows(), ...lunaModelRows()].map((r) => r.id);
    expect(registered, `${id} has no ai_models row: add one in a migration`).toContain(id);
    const priced = [...textPriceRows(), ...lunaPriceRows()].map((p) => p.model_id);
    expect(priced, `${id} has no price row: add one in a migration`).toContain(id);
  });
});
