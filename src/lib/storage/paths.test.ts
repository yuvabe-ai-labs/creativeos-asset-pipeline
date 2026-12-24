import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  pathForTemplateClip,
  pathForProductPicture,
  isProductPicturePath,
  isTemplateClipPath,
  sanitizeSlug,
  timestampSuffix,
  buildStoredName,
  pathForNodeFile,
  pathForImageGen,
  pathForVideoGen,
  pathForClientLogo,
  pathForBrandImage,
  pathForKBDocument,
  pathForBrandAsset,
  pathForMarketThumb,
  pathForMarketMedia,
  extForContentType,
  pathForClientReviewCut,
  clientReviewPrefix,
  pathForAvatarImage,
  pathForAvatarGenerated,
  pathForScriptPanel,
  pathForReelClip,
  pathForDubbing,
  canvasCopilotPrefix,
  pathForCanvasCopilotImage,
} from "./paths";

describe("sanitizeSlug", () => {
  it("lowercases and replaces spaces with dashes", () => {
    expect(sanitizeSlug("My Vacation Photo")).toBe("my-vacation-photo");
  });
  it("strips path separators", () => {
    expect(sanitizeSlug("../etc/passwd")).toBe("etc-passwd");
  });
  it("strips characters outside [a-z0-9-_]", () => {
    expect(sanitizeSlug("hello@world!.txt")).toBe("helloworld.txt");
  });
  it("collapses repeated dashes", () => {
    expect(sanitizeSlug("a   b")).toBe("a-b");
  });
  it("caps length at 60", () => {
    expect(sanitizeSlug("x".repeat(120))).toHaveLength(60);
  });
  it("returns 'untitled' for empty result", () => {
    expect(sanitizeSlug("!!!")).toBe("untitled");
  });
});

describe("timestampSuffix", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-30T14:23:45.678Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("formats UTC with millisecond precision and Z suffix", () => {
    expect(timestampSuffix()).toBe("2026-06-30T14-23-45-678Z");
  });
});

describe("buildStoredName", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-30T14:23:45.678Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("combines sanitized stem, timestamp, and extension", () => {
    expect(buildStoredName("My Vacation Photo.JPG")).toBe(
      "my-vacation-photo__2026-06-30T14-23-45-678Z.jpg",
    );
  });
  it("handles names without an extension", () => {
    expect(buildStoredName("README")).toBe(
      "readme__2026-06-30T14-23-45-678Z",
    );
  });
  it("accepts an explicit slug + ext override", () => {
    expect(buildStoredName(undefined, { slug: "output", ext: "png" })).toBe(
      "output__2026-06-30T14-23-45-678Z.png",
    );
  });
});

describe("path builders", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-30T14:23:45.678Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("pathForNodeFile", () => {
    expect(
      pathForNodeFile({
        clientId: "c1",
        canvasId: "ca1",
        nodeId: "n1",
        filename: "Photo.jpg",
      }),
    ).toBe(
      "clients/c1/canvases/ca1/nodes/n1/files/photo__2026-06-30T14-23-45-678Z.jpg",
    );
  });
  it("pathForImageGen", () => {
    expect(
      pathForImageGen({
        clientId: "c1",
        canvasId: "ca1",
        nodeId: "n1",
        ext: "png",
      }),
    ).toBe(
      "clients/c1/canvases/ca1/nodes/n1/image-gen/output__2026-06-30T14-23-45-678Z.png",
    );
  });
  it("pathForVideoGen defaults ext to mp4", () => {
    expect(
      pathForVideoGen({ clientId: "c1", canvasId: "ca1", nodeId: "n1" }),
    ).toBe(
      "clients/c1/canvases/ca1/nodes/n1/video-gen/output__2026-06-30T14-23-45-678Z.mp4",
    );
  });
  it("pathForClientLogo", () => {
    expect(
      pathForClientLogo({ clientId: "c1", filename: "ACME Logo.png" }),
    ).toBe("clients/c1/logo/acme-logo__2026-06-30T14-23-45-678Z.png");
  });
  it("pathForBrandImage nests under imageId", () => {
    expect(
      pathForBrandImage({
        clientId: "c1",
        imageId: "img1",
        filename: "Hero.jpg",
      }),
    ).toBe(
      "clients/c1/brand-images/img1/hero__2026-06-30T14-23-45-678Z.jpg",
    );
  });
  it("pathForKBDocument nests under docId", () => {
    expect(
      pathForKBDocument({
        clientId: "c1",
        docId: "doc1",
        filename: "Brief.pdf",
      }),
    ).toBe(
      "clients/c1/kb-documents/doc1/brief__2026-06-30T14-23-45-678Z.pdf",
    );
  });
});

describe("pathForBrandAsset", () => {
  it("nests by client, then category, then asset id", () => {
    const path = pathForBrandAsset({
      clientId: "c1", category: "logo", assetId: "a1", filename: "mark.png",
    });
    expect(path.startsWith("clients/c1/brand-kit/logo/a1/")).toBe(true);
  });

  it("separates the three categories", () => {
    const args = { clientId: "c1", assetId: "a1", filename: "x.png" };
    expect(pathForBrandAsset({ ...args, category: "background" })).toContain("/brand-kit/background/");
    expect(pathForBrandAsset({ ...args, category: "product" })).toContain("/brand-kit/product/");
  });

  it("routes the filename through buildStoredName, so a hostile name cannot escape", () => {
    const path = pathForBrandAsset({
      clientId: "c1", category: "logo", assetId: "a1", filename: "../../etc/passwd.png",
    });
    expect(path.startsWith("clients/c1/brand-kit/logo/a1/")).toBe(true);
    expect(path).not.toContain("..");
  });
});

describe("pathForMarketThumb", () => {
  it("scopes thumbnails under the client's market folder by item id", () => {
    expect(pathForMarketThumb({ clientId: "c-1", itemId: "i-9", ext: "jpg" })).toBe(
      "clients/c-1/market/thumbs/i-9.jpg",
    );
  });
});

describe("pathForMarketMedia", () => {
  it("scopes media under the client's market folder by item id", () => {
    expect(pathForMarketMedia({ clientId: "c-1", itemId: "i-9", ext: "mp4" })).toBe(
      "clients/c-1/market/media/i-9.mp4",
    );
  });

  // Deterministic, exactly like pathForMarketThumb: a re-archive must overwrite the
  // one object rather than leaving an orphan behind on every retry.
  it("is stable across calls, so a re-run overwrites instead of accumulating", () => {
    const a = pathForMarketMedia({ clientId: "c-1", itemId: "i-9", ext: "mp4" });
    const b = pathForMarketMedia({ clientId: "c-1", itemId: "i-9", ext: "mp4" });
    expect(a).toBe(b);
  });

  it("sits beside thumbs rather than inside them", () => {
    expect(pathForMarketMedia({ clientId: "c-1", itemId: "i-9", ext: "jpg" })).not.toContain(
      "/thumbs/",
    );
  });
});

describe("extForContentType", () => {
  it("maps the content types the archive actually sees", () => {
    expect(extForContentType("video/mp4")).toBe("mp4");
    expect(extForContentType("image/jpeg")).toBe("jpg");
    expect(extForContentType("image/png")).toBe("png");
  });

  // Providers return the charset suffix and inconsistent casing; both must resolve.
  it("tolerates parameters and casing", () => {
    expect(extForContentType("video/mp4; charset=binary")).toBe("mp4");
    expect(extForContentType("IMAGE/JPEG")).toBe("jpg");
  });

  // An unknown type must still produce a storable path rather than throwing — the
  // archive is best-effort and a weird content-type is not worth losing the bytes.
  it("falls back to bin for anything unrecognised", () => {
    expect(extForContentType("application/x-unknown")).toBe("bin");
  });
});

describe("pathForAvatarImage", () => {
  const args = { clientId: "c1", avatarId: "a1", filename: "My Face.PNG" };

  it("nests under the client, the avatar and the slot", () => {
    const path = pathForAvatarImage({ ...args, slot: "front" });
    expect(path.startsWith("clients/c1/avatars/a1/front/")).toBe(true);
    expect(path.endsWith(".png")).toBe(true);
  });

  it("keeps the two slots apart", () => {
    expect(pathForAvatarImage({ ...args, slot: "sheet" })).toContain("/avatars/a1/sheet/");
  });
});

describe("pathForAvatarGenerated", () => {
  it("keeps generated images apart from uploads, per slot", () => {
    const path = pathForAvatarGenerated({ clientId: "c1", avatarId: "a1", slot: "front", ext: "png" });
    expect(path.startsWith("clients/c1/avatars/a1/generated/front/")).toBe(true);
    expect(path.endsWith(".png")).toBe(true);
    expect(pathForAvatarGenerated({ clientId: "c1", avatarId: "a1", slot: "sheet", ext: "jpg" }))
      .toContain("/generated/sheet/");
  });

  it("names a view's file after the view, so four parallel uploads never share a name", () => {
    const path = pathForAvatarGenerated({ clientId: "c1", avatarId: "a1", slot: "sheet", ext: "png", name: "view-left" });
    expect(path).toMatch(/\/generated\/sheet\/view-left__.+\.png$/);
  });
});

describe("pathForClientReviewCut", () => {
  it("stores the cut under the node's client-review folder", () => {
    const p = pathForClientReviewCut({ clientId: "c", canvasId: "cv", nodeId: "n", ext: "mp4" });
    expect(p.startsWith("clients/c/canvases/cv/nodes/n/client-review/cut__")).toBe(true);
    expect(p.endsWith(".mp4")).toBe(true);
  });
  it("prefix is what the finalize route checks against", () => {
    const args = { clientId: "c", canvasId: "cv", nodeId: "n" };
    expect(pathForClientReviewCut({ ...args, ext: "mov" }).startsWith(clientReviewPrefix(args))).toBe(true);
  });
});

describe("canvasCopilotPrefix", () => {
  it("keeps a canvas copilot's pictures under that canvas", () => {
    expect(canvasCopilotPrefix("c1", "cv1")).toBe("clients/c1/canvases/cv1/copilot/");
  });
});

describe("pathForCanvasCopilotImage", () => {
  it("is one file under the canvas's copilot folder, named by its id", () => {
    const path = pathForCanvasCopilotImage({ clientId: "c1", canvasId: "cv1", id: "abc", ext: "png" });
    expect(path).toBe("clients/c1/canvases/cv1/copilot/abc.png");
    expect(path.startsWith(canvasCopilotPrefix("c1", "cv1"))).toBe(true);
  });
});

describe("pathForScriptPanel", () => {
  it("keeps a script's panels under the script, one folder per shot", () => {
    const path = pathForScriptPanel({ clientId: "c1", scriptId: "s1", shotId: "s01", ext: "png" });
    expect(path).toMatch(/^clients\/c1\/scripts\/s1\/panels\/s01\/panel__.+\.png$/);
  });

  it("never lets a shot id leave its folder", () => {
    expect(pathForScriptPanel({ clientId: "c1", scriptId: "s1", shotId: "../x", ext: "png" })).toContain("/panels/x/");
  });
});

describe("pathForDubbing", () => {
  it("keeps a dub's files under the node, wav for the audio track", () => {
    const base = { clientId: "c", canvasId: "cv", nodeId: "n", generationId: "g" };
    expect(pathForDubbing({ ...base, variant: "dubbed" })).toBe("clients/c/canvases/cv/nodes/n/dubbing/g-dubbed.mp4");
    expect(pathForDubbing({ ...base, variant: "dubbed-audio" })).toBe("clients/c/canvases/cv/nodes/n/dubbing/g-dubbed-audio.wav");
    expect(pathForDubbing({ ...base, variant: "lip-synced" })).toBe("clients/c/canvases/cv/nodes/n/dubbing/g-lip-synced.mp4");
  });
});

describe("template clips", () => {
  const ID = "2b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b";
  it("stores a concept's video under the platform's templates folder", () => {
    expect(pathForTemplateClip({ id: ID, ext: "mp4" })).toBe(`templates/clips/${ID}.mp4`);
  });
  it("recognises only a clip path it could have made", () => {
    expect(isTemplateClipPath(`templates/clips/${ID}.mov`)).toBe(true);
    for (const path of ["clients/c1/x.mp4", `templates/clips/../${ID}.mp4`, `templates/clips/a/${ID}.mp4`, `templates/clips/${ID}.gif`, `templates/clips/${ID}.mp4?x=1`]) {
      expect(isTemplateClipPath(path), path).toBe(false);
    }
  });
});

describe("product pictures", () => {
  const ID = "2b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b";
  it("tells a product picture path from anything else", () => {
    expect(pathForProductPicture({ clientId: "c1", id: ID, ext: "jpg" })).toBe(`clients/c1/products/${ID}.jpg`);
    expect(isProductPicturePath(pathForProductPicture({ clientId: "c1", id: ID, ext: "jpg" }), "c1")).toBe(true);
    expect(isProductPicturePath(pathForProductPicture({ clientId: "c2", id: ID, ext: "jpg" }), "c1")).toBe(false);
    expect(isProductPicturePath(pathForProductPicture({ clientId: "c1", id: ID, ext: "avif" }), "c1")).toBe(true);
    expect(isProductPicturePath("clients/c1/products/../../x.jpg", "c1")).toBe(false);
    expect(isProductPicturePath(`clients/c1/scripts/${ID}.jpg`, "c1")).toBe(false);
    expect(isProductPicturePath(`clients/c1/products/${ID}.gif`, "c1")).toBe(false);
  });
});

describe("pathForReelClip", () => {
  it("keeps a reel's clips under the reel in the client's folder, named by the run that made them", () => {
    expect(pathForReelClip({ clientId: "c1", reelId: "r1", generationId: "g1", ext: "mp4" })).toBe("clients/c1/reels/r1/clips/g1.mp4");
  });
});
