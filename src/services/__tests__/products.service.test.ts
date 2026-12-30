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

describe("productsService.startPage", () => {
  it("posts the link with the read it replaces and the saved product it is for", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ jobId: "j1" }), { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await productsService.startPage("c1", { url: "https://shop.example/p", replaces: "j0", productId: null })).toEqual({ jobId: "j1" });
    const [address, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(address).toBe("/api/clients/c1/products/pages");
    expect(JSON.parse(String(init.body))).toEqual({ url: "https://shop.example/p", replaces: "j0", productId: null });
    vi.unstubAllGlobals();
  });
});
