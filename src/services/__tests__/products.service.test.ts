import { beforeEach, describe, expect, it, vi } from "vitest";

const upload = vi.fn();
vi.mock("@/lib/uploads/client", () => ({ uploadViaSignedUrl: (...args: unknown[]) => upload(...args) }));

import { productsService } from "../products.service";

beforeEach(() => {
  upload.mockReset();
  upload.mockResolvedValue({ url: "https://storage.example/a.jpg" });
});

describe("productsService.uploadPicture", () => {
  it("sends the type the extension names, the same one the sign route signs, whatever the browser says", async () => {
    const file = new File(["x"], "Cream.JPG", { type: "image/png" });
    await productsService.uploadPicture("c1", file);
    expect(upload).toHaveBeenCalledWith(file, expect.objectContaining({ contentType: "image/jpeg" }));
    await productsService.uploadPicture("c1", new File(["x"], "a.jpeg", { type: "" }));
    expect(upload).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ contentType: "image/jpeg" }));
  });
});
