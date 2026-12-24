import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HAPPY_WAN_PRIME_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { reel } from "@/lib/reels/__tests__/fixtures";
import type { ReelClip } from "@/lib/reels/schema";

// Presses Try again: the button is stood in for so its onClick can be called without a browser.
const m = vi.hoisted(() => ({ mutate: vi.fn(), pressed: [] as Array<{ onClick?: () => void; disabledReason?: string | null }> }));
vi.mock("@/components/permissions/gated-button", () => ({
  GatedButton: (props: { onClick?: () => void; disabledReason?: string | null; children?: ReactNode }) => {
    m.pressed.push(props);
    return <span>{props.children}</span>;
  },
}));
vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));
vi.mock("@/hooks/queries/reels", () => {
  const limits = { min: 1, max: 60 };
  const shapes = ["9:16", "16:9"];
  return {
    useMakeClip: () => ({ mutate: m.mutate, isPending: false }),
    useCreateReelAvatar: () => ({ mutate: vi.fn(), isPending: false }),
    useClipCredits: () => 90,
    useClipModels: () => [
      { id: "seedance:seedance-2-5", label: "Seedance 2.5", limits, shapes },
      { id: "alibaba:happy-wan-prime", label: "HappyWan Prime", limits, shapes },
    ],
  };
});
vi.mock("@/hooks/queries/products", () => ({ useUploadProductPicture: () => ({ mutate: vi.fn(), isPending: false }) }));

import { TooltipProvider } from "@/components/ui/tooltip";
import { ClipCard } from "../clip-card";

const models = [
  { id: SEEDANCE_MODEL_ID, label: "Seedance 2.5", limits: { min: 1, max: 60 }, shapes: ["9:16", "16:9"] as Array<"9:16" | "16:9"> },
  { id: HAPPY_WAN_PRIME_MODEL_ID, label: "HappyWan Prime", limits: { min: 1, max: 60 }, shapes: ["9:16", "16:9"] as Array<"9:16" | "16:9"> },
] as const;

describe("ClipCard Try again, pressed", () => {
  it("sends the failed clip's own model, shape, avatar and unticked pictures", () => {
    const r = reel({ onScreen: "person" });
    const skipped = [r.pictures[0]];
    const failed: ReelClip = {
      id: "run-1", status: "failed", error: "x", modelId: HAPPY_WAN_PRIME_MODEL_ID, shape: "16:9", seconds: 18, videoUrl: null,
      avatar: { kind: "avatar", avatarId: "a1", url: "https://x/front.png" }, skipped, version: null, createdAt: "2026-12-22T10:00:00.000Z",
    };
    renderToStaticMarkup(
      <TooltipProvider>
        <ClipCard reel={{ ...r, clips: [failed] }} number={1} clientId="c1" clientSlug="acme" batchId="b1" models={[...models]} mayGenerate />
      </TooltipProvider>,
    );
    const tryAgain = m.pressed.at(-1);
    expect(tryAgain?.disabledReason).toBeNull();
    tryAgain?.onClick?.();
    expect(m.mutate).toHaveBeenCalledTimes(1);
    expect(m.mutate.mock.calls[0][0]).toEqual({
      reelId: r.id, modelId: HAPPY_WAN_PRIME_MODEL_ID, shape: "16:9", avatar: { kind: "avatar", avatarId: "a1" }, skipped,
    });
  });
});
