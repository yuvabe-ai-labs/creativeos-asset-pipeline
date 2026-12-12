// D557 — a video run's estimate and charge, from its model's price row. Client-safe.
import type { VideoProviderUsage } from "@/lib/video-gen/provider-usage";
import { lineFor, priceMeters, type MeterQuantities, type PriceDims } from "./pricing";
import type { AiModelPrice, Meter } from "./types";

export function videoDims(resolution: string | undefined, audioEnabled: boolean): PriceDims {
  return { resolution: resolution ?? "720p", audio: audioEnabled };
}

/** The per-second price: the estimate's base, and the charge when no usage came back. */
export function videoSecondsUsd(
  price: AiModelPrice,
  durationSeconds: number,
  audioEnabled: boolean,
  resolution: string | undefined,
): number | null {
  const line = lineFor(price, "video_second", videoDims(resolution, audioEnabled));
  return line ? durationSeconds * line.unit_usd : null;
}

/** The allowances videoEstimateUsd reads from a price row's estimate, for these resolutions. */
export function videoEstimateKeys(resolutions: readonly string[]): string[] {
  return [
    "input_tokens_per_image", "included_input_tokens", "thought_tokens",
    ...resolutions.map((r) => `edit_input_tokens_per_second_${r}`),
  ];
}

/** What the run is reserved at: the seconds, plus the row's allowances for input and thinking. */
export function videoEstimateUsd(
  price: AiModelPrice,
  a: { durationSeconds: number; audioEnabled: boolean; resolution: string | undefined; images: number; editInputSeconds?: number },
): number | null {
  const base = videoSecondsUsd(price, a.durationSeconds, a.audioEnabled, a.resolution);
  if (base === null) return null;
  const e = price.estimate;
  const perEditSecond =
    e[`edit_input_tokens_per_second_${a.resolution ?? "720p"}`] ?? e.edit_input_tokens_per_second_720p ?? 0;
  const extras = priceMeters(
    price,
    {
      // D635 — `included_input_tokens`: what every request gets before input is billed (H3 Max: 4,096).
      input_token: Math.max(
        0,
        a.images * (e.input_tokens_per_image ?? 0) + (a.editInputSeconds ?? 0) * perEditSecond - (e.included_input_tokens ?? 0),
      ),
      thought_token: e.thought_tokens ?? 0,
    },
    videoDims(a.resolution, a.audioEnabled),
  );
  return base + extras.usd;
}

export function videoUsageMeters(usage: VideoProviderUsage): MeterQuantities {
  switch (usage.kind) {
    case "omni":
      return {
        input_token: usage.inputTokens,
        video_output_token: usage.videoOutputTokens,
        text_output_token: usage.textOutputTokens,
        thought_token: usage.thoughtTokens,
      };
    case "seedance":
      return { video_output_token: usage.completionTokens };
    case "kling":
      return { provider_unit: usage.units };
    case "h3":
      return { video_second: usage.seconds, input_token: usage.billableReferenceTokens };
    default: {
      const unknown: never = usage;
      return unknown;
    }
  }
}

export type VideoCharge = {
  usd: number;
  source: "provider_usage" | "provider_charge" | "request";
  meters: MeterQuantities;
  /** Provider-reported meters the price row has no line for; set only when the charge fell back to seconds. */
  unpriced?: Meter[];
};

/** Kling states what it deducted; Gemini and BytePlus state what was used. */
export function videoBillSource(usage: VideoProviderUsage): "provider_charge" | "provider_usage" {
  switch (usage.kind) {
    case "kling":
      return "provider_charge";
    case "omni":
    case "seedance":
    case "h3":
      return "provider_usage";
    default: {
      const unknown: never = usage;
      return unknown;
    }
  }
}

/** What the run costs: the provider's usage when every meter of it is priced, else the seconds. */
export function videoChargeUsd(
  price: AiModelPrice,
  a: { usage: VideoProviderUsage | null; durationSeconds: number; audioEnabled: boolean; resolution: string | undefined },
): VideoCharge | null {
  if (a.usage) {
    const meters = videoUsageMeters(a.usage);
    const priced = priceMeters(price, meters, videoDims(a.resolution, a.audioEnabled));
    const source = videoBillSource(a.usage);
    if (priced.unpriced.length === 0) return { usd: priced.usd, source, meters };
    // The provider reported meters this row cannot price: charge the seconds, but keep what it sent.
    const usd = videoSecondsUsd(price, a.durationSeconds, a.audioEnabled, a.resolution);
    return usd === null ? null : { usd, source, meters, unpriced: priced.unpriced };
  }
  const usd = videoSecondsUsd(price, a.durationSeconds, a.audioEnabled, a.resolution);
  return usd === null ? null : { usd, source: "request", meters: { video_second: a.durationSeconds } };
}
