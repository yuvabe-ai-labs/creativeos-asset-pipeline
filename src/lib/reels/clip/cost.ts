import type { AiModelPrice, CreditSettings } from "@/lib/ai-models/types";
import { videoEstimateUsd } from "@/lib/ai-models/video-price";
import { creditsFromUsd } from "@/lib/credits/units";

/** A clip's credits, or null while the price is not known. The same sum the server reserves. */
export function clipCredits(
  price: AiModelPrice | null, settings: CreditSettings | null,
  args: { seconds: number; resolution: string | undefined; audioEnabled: boolean; images: number },
): number | null {
  if (!price || !settings) return null;
  const usd = videoEstimateUsd(price, { durationSeconds: args.seconds, audioEnabled: args.audioEnabled, resolution: args.resolution, images: args.images });
  return usd === null ? null : creditsFromUsd(usd, settings);
}
