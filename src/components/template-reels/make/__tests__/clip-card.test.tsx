import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HAPPY_WAN_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { reel } from "@/lib/reels/__tests__/fixtures";
import type { Reel, ReelClip } from "@/lib/reels/schema";

vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));
vi.mock("@/hooks/queries/reels", () => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false });
  const limits = { min: 1, max: 60 };
  const shapes = ["9:16", "16:9"];
  return {
    useMakeClip: mutation, useCreateReelAvatar: mutation, useClipCredits: () => 90,
    useClipModels: () => [
      { id: "seedance:seedance-2-5", label: "Seedance 2.5", limits, shapes },
      { id: "alibaba:happy-wan", label: "HappyWan", limits, shapes },
    ],
  };
});
vi.mock("@/hooks/queries/products", () => ({ useUploadProductPicture: () => ({ mutate: vi.fn(), isPending: false }) }));

import { TooltipProvider } from "@/components/ui/tooltip";
import { ClipCard } from "../clip-card";

const models = [
  { id: SEEDANCE_MODEL_ID, label: "Seedance 2.5", limits: { min: 1, max: 60 }, shapes: ["9:16", "16:9"] as Array<"9:16" | "16:9"> },
  { id: HAPPY_WAN_MODEL_ID, label: "HappyWan", limits: { min: 1, max: 60 }, shapes: ["9:16", "16:9"] as Array<"9:16" | "16:9"> },
] as const;
const clip = (over: Partial<ReelClip>): ReelClip => ({
  id: "v1", status: "ready", error: null, modelId: SEEDANCE_MODEL_ID, shape: "9:16", seconds: 20, videoUrl: "https://x/v1.mp4",
  avatar: null, skipped: [], version: 1, createdAt: "2026-12-22T10:00:00.000Z", ...over,
});
const render = (r: Reel) => renderToStaticMarkup(
  <TooltipProvider><ClipCard reel={r} number={2} clientId="c1" clientSlug="acme" batchId="b1" models={[...models]} mayGenerate /></TooltipProvider>);
const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("ClipCard", () => {
  it("a made clip: its model and shape, the newest version playing, the versions, and Make it again to the board", () => {
    const markup = render(reel({ clips: [clip({}), clip({ id: "v2", version: 2, videoUrl: "https://x/v2.mp4" })] }));
    expect(text(markup)).toContain("Seedance 2.5 · Upright 9:16");
    expect(text(markup)).toContain("Clip made · version 2");
    expect(markup).toMatch(/<video[^>]*src="https:\/\/x\/v2.mp4"/);
    expect(markup).toContain("aspect-[9/16]");
    expect(text(markup)).toContain("Version 2 of 2");
    expect(markup).toMatch(/aria-label="Later version"[^>]*disabled/);
    expect(markup).toMatch(/<a[^>]*href="\/clients\/acme\/scripts\/template\/reels\/b1#reel-[^"]*"[^>]*>Make it again/);
    expect(text(markup)).not.toContain("Try again");
    expect(text(markup)).not.toContain("Open board");
  });
  it("one made clip shows no versions", () => {
    expect(text(render(reel({ clips: [clip({})] })))).not.toContain("Version 1 of 1");
  });
  it("a clip being made: the line said politely, the wide dark box, no foot action", () => {
    const markup = render(reel({ clips: [clip({}), clip({ id: "run-2", status: "making", modelId: HAPPY_WAN_MODEL_ID, shape: "16:9", videoUrl: null, version: null })] }));
    expect(markup).toMatch(/aria-live="polite"[^>]*>Making the clip/);
    expect(text(markup)).toContain("HappyWan · Wide 16:9");
    expect(markup).toContain("aspect-video");
    expect(markup).not.toContain("<video");
    expect(text(markup)).not.toMatch(/Make it again|Try again/);
  });
  it("a failed clip and none made: its error as an alert, No clip yet, and Try again with its cost", () => {
    const markup = render(reel({ clips: [clip({ id: "run-1", status: "failed", error: "Could not make this clip. Nothing was charged. Try again.", videoUrl: null, version: null })] }));
    expect(markup).toMatch(/role="alert"[^>]*>Could not make this clip\. Nothing was charged\. Try again\./);
    expect(text(markup)).toContain("No clip yet");
    expect(text(markup)).toMatch(/Try again · 90 credits/);
    expect(text(markup)).not.toContain("Make it again");
    expect(markup).toMatch(/<a[^>]*href="\/clients\/acme\/scripts\/template\/reels\/b1#reel-[^"]*"[^>]*>Open board/);
  });
  it("a failed clip after a made one keeps the made one playing", () => {
    const markup = render(reel({ clips: [clip({}), clip({ id: "run-2", status: "failed", error: "Could not make this clip.", videoUrl: null, version: null })] }));
    expect(markup).toMatch(/<video[^>]*src="https:\/\/x\/v1.mp4"/);
    expect(text(markup)).toContain("Try again");
  });
});

describe("ClipCard Try again", () => {
  it("keeps a failed clip's brand avatar: the page reads no avatar list", () => {
    const markup = render(reel({ onScreen: "person", clips: [clip({ id: "run-1", status: "failed", error: "x", videoUrl: null, version: null,
      avatar: { kind: "avatar", avatarId: "a1", url: "https://x/front.png" } })] }));
    const button = (markup.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []).find((b) => b.includes("Try again")) ?? "";
    expect(button).not.toMatch(/\sdisabled(=""|\s|>)/);
    expect(button).not.toContain("data-disabled");
    expect(text(markup)).not.toContain("Choose an avatar first.");
  });
});
