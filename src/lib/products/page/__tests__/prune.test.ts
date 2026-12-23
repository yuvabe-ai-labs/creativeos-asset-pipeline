import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ getJob: vi.fn(), setJobResult: vi.fn(), listPicturesOfPage: vi.fn(), removeObject: vi.fn() }));
vi.mock("@/lib/jobs/db", () => ({ getJob: m.getJob, setJobResult: m.setJobResult }));
vi.mock("@/lib/db/products", () => ({ listPicturesOfPage: m.listPicturesOfPage }));
vi.mock("@/lib/storage", () => ({ removeObject: m.removeObject, isProductPictureUrl: (url: string, clientId: string) => url.startsWith(`https://s/clients/${clientId}/products/`) }));

import { prunePageRead } from "../prune";

const pic = (n: string) => `https://s/clients/c1/products/${n}.jpg`;
const result = { url: "https://shop.example/p", title: "T", text: "the page's words", pictures: [{ url: pic("a"), gallery: true }, { url: pic("b"), gallery: true }, { url: pic("c"), gallery: false }, { url: pic("d"), gallery: false }] };
const job = (over: Record<string, unknown> = {}) => ({ id: "j1", kind: "product-page-read", client_id: "c1", status: "succeeded", result, ...over });

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.getJob.mockResolvedValue(job());
  m.listPicturesOfPage.mockResolvedValue([pic("a"), pic("c"), pic("upload")]);
});

describe("prunePageRead", () => {
  it("keeps only the pictures a product uses: the rest leave the page's list, then storage", async () => {
    await prunePageRead("c1", "j1");
    expect(m.listPicturesOfPage).toHaveBeenCalledWith("c1", "j1");
    expect(m.setJobResult).toHaveBeenCalledWith("j1", { ...result, pictures: [{ url: pic("a"), gallery: true }, { url: pic("c"), gallery: false }] });
    expect(m.removeObject.mock.calls.map((c) => c[0]).sort()).toEqual([pic("b"), pic("d")]);
    expect(m.setJobResult.mock.invocationCallOrder[0]).toBeLessThan(m.removeObject.mock.invocationCallOrder[0]); // never listed once gone
  });
  it("keeps a picture any product of this page uses, and the page's words", async () => {
    m.listPicturesOfPage.mockResolvedValue([pic("a"), pic("b"), pic("c"), pic("d")]);
    await prunePageRead("c1", "j1");
    expect(m.setJobResult).not.toHaveBeenCalled();
    expect(m.removeObject).not.toHaveBeenCalled();
  });
  it("touches nothing for another brand's read, another kind of job, or a read that has not finished", async () => {
    for (const j of [null, job({ client_id: "c2" }), job({ kind: "product-read" }), job({ status: "running", result: null })]) {
      m.getJob.mockResolvedValue(j);
      await prunePageRead("c1", "j1");
    }
    expect(m.listPicturesOfPage).not.toHaveBeenCalled();
    expect(m.setJobResult).not.toHaveBeenCalled();
    expect(m.removeObject).not.toHaveBeenCalled();
  });
  it("removes nothing when the products can't be read: a failed read is never 'no product uses it'", async () => {
    m.listPicturesOfPage.mockRejectedValue(new Error("db down"));
    await expect(prunePageRead("c1", "j1")).rejects.toThrow("db down");
    expect(m.setJobResult).not.toHaveBeenCalled();
    expect(m.removeObject).not.toHaveBeenCalled();
  });
  it("never removes a file that is not this brand's product picture, and a file that won't go does not stop the rest", async () => {
    const foreign = "https://s/clients/c2/products/x.jpg";
    m.getJob.mockResolvedValue(job({ result: { ...result, pictures: [...result.pictures, { url: foreign, gallery: false }] } }));
    m.removeObject.mockRejectedValueOnce(new Error("storage hiccup"));
    await prunePageRead("c1", "j1");
    const removed = m.removeObject.mock.calls.map((c) => c[0]);
    expect(removed).not.toContain(foreign);
    expect(removed.sort()).toEqual([pic("b"), pic("d")]);
  });
});
