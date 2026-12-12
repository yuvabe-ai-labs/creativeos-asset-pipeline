// Which writer a Multishot node's target model gets (D236).
//
// Its own file so the two prompt modules stay a clean DAG: generate.ts is canonical and imports
// neither, kling.ts imports generate.ts, and only this file imports both. Putting the router in
// generate.ts would make the two import each other.
import { multishotCapabilityFor } from "@/lib/nodes/multishot-models";
import {
  KLING_OMNI_MODEL_ID, SEEDANCE_MODEL_ID, KLING_4_MODEL_ID, HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID, H3_MAX_MODEL_ID,
} from "@/lib/ai-models/model-ids";
import {
  multishotPromptGenerate,
  type MultishotPromptSpec,
} from "./multishot-prompt-generate";
import { multishotPromptKling } from "./multishot-prompt-kling";
import { multishotPromptSeedance } from "./multishot-prompt-seedance";
import { multishotPromptKling4, multishotPromptHappyWan, multishotPromptH3 } from "./multishot-prompt-fal";

/**
 * Routes on the CAPABILITY's id, not on the raw string, so an unknown or absent `targetModel`
 * lands on the same default the ladder's ceiling already used. A node cannot end up with Omni's
 * limits and another model's prompt.
 */
export function multishotPromptFor(
  targetModel: string | undefined | null,
): MultishotPromptSpec {
  const cap = multishotCapabilityFor(targetModel);
  if (cap.id === KLING_OMNI_MODEL_ID) return multishotPromptKling();
  if (cap.id === SEEDANCE_MODEL_ID) return multishotPromptSeedance();
  // D639 — the fal models.
  if (cap.id === KLING_4_MODEL_ID) return multishotPromptKling4();
  if (cap.id === HAPPY_WAN_MODEL_ID || cap.id === HAPPY_WAN_PRIME_MODEL_ID) return multishotPromptHappyWan();
  if (cap.id === H3_MAX_MODEL_ID) return multishotPromptH3();
  return multishotPromptGenerate();
}
