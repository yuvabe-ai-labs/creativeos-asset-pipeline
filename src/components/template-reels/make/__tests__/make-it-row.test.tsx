import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HAPPY_WAN_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { SEEDANCE_FACE_MODEL_ID } from "@/lib/avatars/constants";
import type { Avatar } from "@/lib/avatars/schema";
import { reel } from "@/lib/reels/__tests__/fixtures";
import { reelAvatarPromptFor } from "@/lib/reels/clip/avatar-description";
import type { Reel, ReelClip } from "@/lib/reels/schema";

vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));
vi.mock("@/hooks/queries/reels", () => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false });
  const limits = { min: 4, max: 20 };
  const shapes = ["9:16", "16:9"];
  return {
    useMakeClip: mutation, useCreateReelAvatar: mutation, useClipCredits: () => 90, useAvatarCredits: () => 6,
    useClipModels: () => [
      { id: "seedance:seedance-2-5", label: "Seedance 2.5", limits, shapes },
      { id: "alibaba:happy-wan", label: "HappyWan", limits, shapes },
      { id: "alibaba:happy-wan-prime", label: "HappyWan Prime", limits, shapes },
    ],
  };
});
vi.mock("@/hooks/queries/products", () => ({ useUploadProductPicture: () => ({ mutate: vi.fn(), isPending: false }) }));

import { TooltipProvider } from "@/components/ui/tooltip";
import { MakeItRow } from "../make-it-row";

const failed = (over: Partial<ReelClip>): ReelClip => ({
  id: "run-1", status: "failed", error: "x", modelId: SEEDANCE_MODEL_ID, shape: "9:16", seconds: 18, videoUrl: null,
  avatar: null, skipped: [], version: null, createdAt: "2026-12-22T10:00:00.000Z", ...over,
});
const brand = (id: string, name: string, modelId: string): Avatar => ({
  id, name, front: { url: `https://x/${id}.png`, source: { kind: "generated", modelId }, width: null, height: null, sizeBytes: 1 }, archivedAt: null,
} as unknown as Avatar);
const avatars = [brand("a1", "Priya", SEEDANCE_FACE_MODEL_ID), brand("a2", "Anita", "openai:gpt-image-1")];
const render = (r: Reel, list: Avatar[] = avatars) =>
  renderToStaticMarkup(<TooltipProvider><MakeItRow reel={r} clientId="c1" batchId="b1" avatars={list} mayGenerate /></TooltipProvider>);
const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const makeButton = (markup: string) => (markup.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []).find((b) => text(b).includes("Make it")) ?? "";

describe("MakeItRow", () => {
  it("on Seedance: Create avatar with its cost, every product picture ticked to send, and the line about photos", () => {
    const markup = render(reel());
    expect(text(markup)).toMatch(/Create avatar\s*·\s*6\s*credits/);
    // The box under the tile starts with the description the avatar will be made from.
    expect(markup).toMatch(/<textarea[^>]*aria-label="Describe the avatar \(optional\)"[^>]*>An Indian woman in her late twenties/);
    expect(text(markup)).toContain("Select a model and aspect ratio");
    expect(text(markup)).toContain("Select product pictures");
    expect(text(markup)).toContain("Select an avatar");
    expect(text(markup)).toContain("Seedance can't use a real person's photo. Untick any picture that shows a person.");
    expect(markup.match(/role="checkbox"[^>]*aria-checked="true"/g)).toHaveLength(2);
    expect(text(markup)).toContain("Or use one of the brand's avatars");
  });
  it("offers on Seedance only the brand's avatars made with Seedream", () => {
    const markup = render(reel());
    expect(markup).toContain('aria-label="Priya"');
    expect(markup).not.toContain('aria-label="Anita"');
  });
  it("starts from the newest clip: its model, its avatar and its unticked pictures", () => {
    const skipped = render(reel({ clips: [failed({ skipped: ["https://x/p1.jpg"] })] }));
    expect(skipped.match(/role="checkbox"[^>]*aria-checked="true"/g)).toHaveLength(1);
    const happy = render(reel({ clips: [failed({ modelId: HAPPY_WAN_MODEL_ID, avatar: { kind: "picture", url: "https://x/p2.jpg" } })] }));
    expect(text(happy)).toContain("Or use a photo: one of the product's pictures, or your own");
    expect(text(happy)).toContain("Or use one of the brand's avatars");
    expect(happy).toContain('aria-label="Anita"');
    expect(happy).toMatch(/aria-pressed="true"[^>]*aria-label="Use picture 2 for the avatar"/);
    expect(happy).toContain('alt="The avatar"');
    expect(text(happy)).toContain("Upload"); // another photo can always be uploaded
  });
  it("every model has the same three groups, the tick on each product picture, and Create avatar", () => {
    const seedance = render(reel());
    const happy = render(reel({ clips: [failed({ modelId: HAPPY_WAN_MODEL_ID })] }));
    for (const markup of [seedance, happy]) {
      for (const title of ["Select a model and aspect ratio", "Select product pictures", "Select an avatar"]) expect(text(markup)).toContain(title);
      expect(markup.match(/role="checkbox"/g)).toHaveLength(2);
      expect(text(markup)).toMatch(/Create avatar\s*·\s*6\s*credits/);
      expect(markup).toContain("<textarea");
    }
    // Only the models that take a photo offer one: a product picture or an upload.
    expect(text(happy)).toContain("Upload");
    expect(text(seedance)).not.toContain("Upload");
    expect(text(seedance)).toContain("Seedance can't use a real person's photo.");
    expect(text(happy)).not.toContain("Seedance can't use");
  });
  it("Make it shows its cost and is off, with the reason, until there is an avatar", () => {
    const markup = render(reel());
    expect(text(makeButton(markup))).toMatch(/Make it\s*·\s*90\s*credits/);
    expect(makeButton(markup)).toContain('disabled=""');
    expect(text(markup)).toContain("Choose an avatar first.");
    const ready = render(reel({ clips: [failed({ avatar: { kind: "avatar", avatarId: "a1", url: "https://x/a1.png" } })] }));
    expect(makeButton(ready)).not.toContain('disabled=""');
  });
  it("an avatar this reel made can be created again, from the description it was made from", () => {
    const made = { ...brand("a1", "Priya", SEEDANCE_FACE_MODEL_ID) } as Avatar;
    (made.front!.source as { prompt?: string }).prompt = reelAvatarPromptFor("A woman in her 30s, green jumper");
    const chosen = failed({ avatar: { kind: "avatar", avatarId: "a1", url: "https://x/a1.png" } });
    const markup = render(reel({ clips: [chosen], madeAvatarIds: ["a1"] }), [made]);
    expect(text(markup)).toMatch(/Create again\s*·\s*6\s*credits/);
    expect(markup).toMatch(/<textarea[^>]*>A woman in her 30s, green jumper<\/textarea>/);
  });
  it("with an avatar made in the Avatars studio chosen, the button creates a new avatar and never changes that one", () => {
    const chosen = failed({ avatar: { kind: "avatar", avatarId: "a1", url: "https://x/a1.png" } });
    const markup = render(reel({ clips: [chosen] }));
    expect(markup).toContain('alt="The avatar"');
    expect(text(markup)).toMatch(/Create avatar\s*·\s*6\s*credits/);
    expect(text(markup)).not.toContain("Create again");
    // The box holds the reel's own description, not the studio avatar's.
    expect(markup).toMatch(/<textarea[^>]*>An Indian woman in her late twenties/);
  });
  it("a failed clip says why on the board, beside Make it", () => {
    const markup = render(reel({ clips: [failed({ error: "Seedance refused a picture of a person." })] }));
    expect(markup).toMatch(/role="alert"[^>]*>Seedance refused a picture of a person\./);
    expect(render(reel())).not.toContain('role="alert"');
  });
  it("the clip has its own area on the board: empty before one is made, then the video and Make it again", () => {
    const none = render(reel());
    expect(none).toContain('aria-label="Clip"');
    expect(text(none)).toContain("No clip yet");
    expect(none).not.toContain("<video");
    const ready = (id: string, version: number) => failed({ id, status: "ready", error: null, videoUrl: `https://x/${id}.mp4`, version });
    const made = render(reel({ clips: [ready("v1", 1), ready("v2", 2)] }));
    expect(made).toContain('aria-label="Clip · version 2"');
    expect(made).toMatch(/<video[^>]*src="https:\/\/x\/v2\.mp4"/);
    expect(text(made)).toContain("Version 2 of 2");
    expect(text(makeButton(made))).toMatch(/Make it again\s*·\s*90\s*credits/);
  });
  it("a reel with no person on screen has no avatar part", () => {
    const markup = render(reel({ onScreen: "hands" }));
    expect(text(markup)).not.toContain("Create avatar");
    expect(text(markup)).not.toContain("brand's avatars");
    expect(makeButton(markup)).not.toContain('disabled=""');
  });
});
