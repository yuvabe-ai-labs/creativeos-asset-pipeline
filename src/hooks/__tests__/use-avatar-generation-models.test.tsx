import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { seededModelCatalog, withModel } from "@/lib/ai-models/test-catalog";
import { imageModelsFrom, type ImageModels } from "@/lib/ai-models/model-lists";
import { AVATAR_DEFAULT_FRONT_MODEL_ID } from "@/lib/avatars/constants";
import type { Avatar } from "@/lib/avatars/schema";
import { useAvatarGeneration } from "../use-avatar-generation";

const state = vi.hoisted(() => ({ images: null as unknown as ImageModels }));
vi.mock("@/hooks/queries/ai-models", async (orig) => ({
  ...(await orig<typeof import("@/hooks/queries/ai-models")>()),
  useImageModels: () => state.images,
}));

function startsOn(images: ImageModels): string {
  state.images = images;
  let front = "";
  function Probe() {
    const g = useAvatarGeneration({
      clientId: "c1", avatarId: null, ensureAvatar: async () => ({}) as Avatar, onAvatar: () => {},
    });
    front = g.composer.modelId;
    return null;
  }
  renderToStaticMarkup(<Probe />);
  return front;
}

// The sheet has no model of its own to start on: it uses the look's (sheetModelFor).
describe("useAvatarGeneration model defaults (D566)", () => {
  it("starts the look on the Studio's default while it is live", () => {
    expect(startsOn(imageModelsFrom(seededModelCatalog()))).toBe(AVATAR_DEFAULT_FRONT_MODEL_ID);
  });

  it("starts on the live fallback when the default is hidden", () => {
    const images = imageModelsFrom(withModel(seededModelCatalog(), AVATAR_DEFAULT_FRONT_MODEL_ID, { status: "hidden" }));
    const got = startsOn(images);
    expect(got).toBe(images.liveOr(AVATAR_DEFAULT_FRONT_MODEL_ID));
    expect(got).not.toBe(AVATAR_DEFAULT_FRONT_MODEL_ID);
  });
});
