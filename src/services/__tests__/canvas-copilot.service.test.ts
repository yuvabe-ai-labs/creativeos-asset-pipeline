import { beforeEach, describe, expect, it, vi } from "vitest";

const upload = vi.fn();
vi.mock("@/lib/uploads/client", () => ({ uploadViaSignedUrl: (...args: unknown[]) => upload(...args) }));

import { canvasCopilotService } from "../canvas-copilot.service";
import { contentTypeForExt } from "@/lib/storage/paths";

const picture = { kind: "image", id: "0b7d7a0e-6a4f-4c0e-9a55-1f1f8f3a2c11", name: "look.png", url: "https://storage.example/look.png" };

beforeEach(() => {
  upload.mockReset();
  upload.mockResolvedValue(picture);
});

describe("canvasCopilotService.uploadImage", () => {
  it("signs and finalizes under the canvas, with the session that holds it", async () => {
    const file = new File(["x"], "look.png", { type: "image/png" });
    await expect(canvasCopilotService.uploadImage("cv1", "s1", file)).resolves.toEqual(picture);
    expect(upload).toHaveBeenCalledWith(file, {
      signEndpoint: "/api/canvases/cv1/copilot/attachments/sign",
      finalizeEndpoint: "/api/canvases/cv1/copilot/attachments/finalize",
      signBody: { sessionId: "s1" },
      finalizeBody: { sessionId: "s1" },
      contentType: undefined,
    });
  });

  it("sends the extension's type when the browser gave the file none (R17)", async () => {
    for (const [name, type] of [["a.PNG", "image/png"], ["b.jpg", "image/jpeg"], ["c.jpeg", "image/jpeg"], ["d.webp", "image/webp"]]) {
      upload.mockClear();
      await canvasCopilotService.uploadImage("cv1", "s1", new File(["x"], name));
      expect(upload.mock.calls[0][1]).toMatchObject({ contentType: type });
    }
  });
});

describe("contentTypeForExt", () => {
  it("is the reverse of extForContentType, with jpeg read as jpg", () => {
    expect(contentTypeForExt("png")).toBe("image/png");
    expect(contentTypeForExt("JPEG")).toBe("image/jpeg");
    expect(contentTypeForExt("jpg")).toBe("image/jpeg");
    expect(contentTypeForExt("webp")).toBe("image/webp");
    expect(contentTypeForExt("exe")).toBe("");
  });
});
