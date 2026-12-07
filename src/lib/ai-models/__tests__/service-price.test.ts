import { describe, it, expect } from "vitest";
import {
  dubUsd, lipSyncUsd, voiceChangeEstimateUsd, voiceChangeCharge, transcribeEstimateUsd, transcribeFilesEstimateUsd,
  transcribeCharge, promptFlatUsd, promptFlatCredits, promptCharge, promptRunRecord,
} from "../service-price";
import type { AiModelPrice } from "../types";

const row = (lines: AiModelPrice["lines"], estimate: Record<string, number> = {}): AiModelPrice => ({
  id: "p", modelId: "m", effectiveFrom: "2026-01-01T00:00:00Z", lines, estimate, sourceUrl: null, note: null,
});

describe("dub and lip sync", () => {
  it("bills a dub per whole second of source", () => {
    const p = row([{ meter: "audio_second", unit_usd: 0.01 }]);
    expect(dubUsd(p, 10.2)).toBeCloseTo(0.11, 10);
  });
  it("bills lip sync per second", () => {
    expect(lipSyncUsd(row([{ meter: "video_second", unit_usd: 0.1 }]), 6)).toBeCloseTo(0.6, 10);
  });
  it("does not round lip sync seconds up", () => {
    expect(lipSyncUsd(row([{ meter: "video_second", unit_usd: 0.1 }]), 6.4)).toBeCloseTo(0.64, 10);
  });
  it("is null when the row has no line for the meter", () => {
    expect(dubUsd(row([{ meter: "video_second", unit_usd: 1 }]), 5)).toBeNull();
  });
});

describe("voice change", () => {
  const p = row([{ meter: "audio_second", unit_usd: 0.002 }, { meter: "provider_credit", unit_usd: 0.000182 }]);
  it("estimates seconds × the voice's multiplier", () => {
    expect(voiceChangeEstimateUsd(p, 30, 2)).toBeCloseTo(0.12, 10);
  });
  it("charges ElevenLabs' reported credits when it sent them", () => {
    const c = voiceChangeCharge(p, { characterCost: 30, seconds: 3, priceMultiplier: 1 })!;
    expect(c.usd).toBeCloseTo(30 * 0.000182, 10);
    expect(c.bill).toEqual({ source: "provider_charge", meters: { provider_credit: 30 } });
  });
  it("falls back to the seconds without a reported cost", () => {
    const c = voiceChangeCharge(p, { characterCost: null, seconds: 30, priceMultiplier: 2 })!;
    expect(c.usd).toBeCloseTo(0.12, 10);
    expect(c.bill).toEqual({ source: "request", meters: { audio_second: 60 } });
  });
  it("falls back when the reported cost is 0", () => {
    const c = voiceChangeCharge(p, { characterCost: 0, seconds: 10, priceMultiplier: 1 })!;
    expect(c.bill).toEqual({ source: "request", meters: { audio_second: 10 } });
    expect(c.usd).toBeCloseTo(0.02, 10);
  });
  it("falls back to the seconds when the credit line is missing", () => {
    const q = row([{ meter: "audio_second", unit_usd: 0.002 }]);
    const c = voiceChangeCharge(q, { characterCost: 30, seconds: 10, priceMultiplier: 1 })!;
    expect(c.bill.source).toBe("request");
    expect(c.usd).toBeCloseTo(0.02, 10);
  });
});

describe("transcribe", () => {
  const p = row([{ meter: "provider_credit", unit_usd: 0.000182 }], { provider_credits_per_audio_second: 0.2834 });
  it("estimates the seconds' credits, rounded up to whole credits, at the credit price", () => {
    expect(transcribeEstimateUsd(p, 60)).toBeCloseTo(18 * 0.000182, 10);
  });
  it("rounds each file up on its own, as ElevenLabs bills each file", () => {
    // 20 clips of 3 s: 1 credit each = 20, not ceil(60 x 0.2834) = 18
    expect(transcribeFilesEstimateUsd(p, Array(20).fill(3))).toBeCloseTo(20 * 0.000182, 10);
    expect(transcribeFilesEstimateUsd(p, [60])).toBeCloseTo(transcribeEstimateUsd(p, 60)!, 10);
    expect(transcribeFilesEstimateUsd(p, [])).toBe(0);
    expect(transcribeFilesEstimateUsd(row([{ meter: "provider_credit", unit_usd: 1 }]), [3])).toBeNull();
  });
  it("is null without the allowance key or credit line", () => {
    expect(transcribeEstimateUsd(row([{ meter: "provider_credit", unit_usd: 1 }]), 60)).toBeNull();
    expect(transcribeEstimateUsd(row([], { provider_credits_per_audio_second: 0.2834 }), 60)).toBeNull();
  });
  it("charges the credits ElevenLabs reported, keeping its fiat header only in raw", () => {
    const c = transcribeCharge(p, { providerCredits: 17, providerUsd: 0.2992, seconds: 60 })!;
    expect(c.usd).toBeCloseTo(17 * 0.000182, 10);
    expect(c.bill).toEqual({
      source: "provider_charge",
      meters: { provider_credit: 17 },
      raw: { fiat_cost_before_overages: 0.2992 },
    });
  });
  it("falls back to the estimated credits without a reported cost", () => {
    const c = transcribeCharge(p, { providerCredits: null, providerUsd: null, seconds: 60 })!;
    expect(c.usd).toBeCloseTo(18 * 0.000182, 10);
    expect(c.bill).toEqual({ source: "request", meters: { provider_credit: 18 } });
  });
});

describe("prompt", () => {
  const p = row([
    { meter: "request", unit_usd: 0.005 },
    { meter: "input_image", unit_usd: 0.0025 },
    { meter: "input_token", unit_usd: 0.00000075 },
    { meter: "cached_input_token", unit_usd: 0.000000075 },
    { meter: "text_output_token", unit_usd: 0.0000045 },
  ]);
  const usage = {
    prompt_tokens: 8606, completion_tokens: 160, total_tokens: 8766,
    prompt_tokens_details: { cached_tokens: 3968 },
  };
  it("prices the flat amount in USD: the base plus each attachment", () => {
    expect(promptFlatUsd(p, 0)).toBeCloseTo(0.005, 10);
    expect(promptFlatUsd(p, 1)).toBeCloseTo(0.0075, 10);
    expect(promptFlatUsd(p, 3)).toBeCloseTo(0.0125, 10);
  });
  it("converts the flat amount to credits without rounding", () => {
    expect(promptFlatCredits(p, 0)).toBe(5);
    expect(promptFlatCredits(p, 1)).toBe(7.5);
    expect(promptFlatCredits(p, 3)).toBe(12.5);
  });
  it("is null without the flat lines", () => {
    expect(promptFlatUsd(row([]), 1)).toBeNull();
    expect(promptFlatCredits(row([]), 1)).toBeNull();
    expect(promptFlatCredits(row([{ meter: "input_image", unit_usd: 0.0025 }]), 1)).toBeNull();
  });
  it("clamps cached tokens above the prompt tokens", () => {
    const c = promptCharge(p, { prompt_tokens: 100, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 500 } }, 0)!;
    expect(c.bill.meters).toEqual({ input_token: 0, cached_input_token: 100, text_output_token: 10 });
  });
  it("is null when the flat lines are missing", () => {
    expect(promptCharge(row([{ meter: "input_token", unit_usd: 0.00000075 }]), usage, 0)).toBeNull();
  });
  it("charges the flat amount and records the real token cost beside it", () => {
    const c = promptCharge(p, usage, 2)!;
    expect(c.usd).toBeCloseTo(0.01, 10);
    expect(c.recordedUsd).toBeCloseTo((8606 - 3968) * 0.00000075 + 3968 * 0.000000075 + 160 * 0.0000045, 12);
    expect(c.bill).toEqual({
      source: "provider_usage",
      meters: { input_token: 4638, cached_input_token: 3968, text_output_token: 160 },
    });
  });
  it("records null when a token meter is unpriced, still charging the flat amount", () => {
    const c = promptCharge(row([{ meter: "request", unit_usd: 0.005 }, { meter: "input_image", unit_usd: 0.0025 }]), usage, 0)!;
    expect(c.usd).toBeCloseTo(0.005, 10);
    expect(c.recordedUsd).toBeNull();
  });
});

describe("promptRunRecord", () => {
  const flat = row([{ meter: "request", unit_usd: 0.005 }, { meter: "input_image", unit_usd: 0.0025 }, { meter: "input_token", unit_usd: 0.000001 }, { meter: "text_output_token", unit_usd: 0.000002 }]);
  const usage = { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 };
  it("charges the flat credits, records the token cost and keeps the usage block in raw", () => {
    const r = promptRunRecord(flat, usage, 1)!;
    expect(r.credits).toBe(7.5);
    expect(r.costUsd).toBeCloseTo(100 * 0.000001 + 10 * 0.000002, 12);
    expect(r.bill).toEqual({ source: "provider_usage", meters: { input_token: 100, text_output_token: 10 }, raw: usage });
  });
  it("with no usage records the request and no cost", () => {
    expect(promptRunRecord(flat, null, 2)).toEqual({ credits: 10, costUsd: null, bill: { source: "request", meters: { request: 1, input_image: 2 } } });
  });
  it("is null when the row has no flat price", () => {
    expect(promptRunRecord(row([{ meter: "input_token", unit_usd: 0.000001 }]), null, 0)).toBeNull();
  });
  // D618 — the multishot writer runs on another model than the prompt row's.
  it("records the token cost at the writing model's rates, and keeps the flat credits", () => {
    const writer = row([{ meter: "input_token", unit_usd: 1e-7 }, { meter: "text_output_token", unit_usd: 5e-7 }]);
    const r = promptRunRecord(flat, usage, 1, writer)!;
    expect(r.credits).toBe(7.5);
    expect(r.costUsd).toBeCloseTo(100 * 1e-7 + 10 * 5e-7, 12);
  });
  it("records no cost when the writing model has no row, rather than another model's rates", () => {
    const r = promptRunRecord(flat, usage, 1, null)!;
    expect(r.credits).toBe(7.5);
    expect(r.costUsd).toBeNull();
  });
});
