import { describe, it, expect, vi, beforeEach } from "vitest";
import { skinCategory } from "@/lib/products/__tests__/fixtures";
import { emptyDetails } from "@/lib/products/answers";

const mockFrom = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: () => ({ from: mockFrom }) }));
vi.mock("server-only", () => ({}));

import { clientHasProducts, listPicturesOfPage, listClientProducts, getClientProduct, addClientProduct, saveClientProduct, ProductNameTakenError } from "./products";

type Call = [method: string, ...args: unknown[]];
function chain(result: { data?: unknown; error?: unknown }) {
  const calls: Call[] = [];
  const c: Record<string, unknown> = new Proxy({}, {
    get(_, key: string) {
      if (key === "then") return (resolve: (v: unknown) => void) => resolve({ data: null, error: null, ...result });
      return (...args: unknown[]) => { calls.push([key, ...args]); return c; };
    },
  });
  return { c, calls, arg: (method: string) => calls.find((x) => x[0] === method)?.[1] };
}
const queue = (...chains: ReturnType<typeof chain>[]) => chains.forEach((x) => mockFrom.mockReturnValueOnce(x.c));

const form = { categoryId: skinCategory.id, name: "Kojic", productType: "Night cream", pictures: [{ url: "https://s/a.jpg" }], details: emptyDetails(), page: null };
const full = { id: "p1", client_id: "client-1", category_id: skinCategory.id, name: "Kojic", product_type: "Night cream", pictures: [{ url: "u" }], details: {} };

beforeEach(() => mockFrom.mockReset());

describe("product db access", () => {
  it("reads only this brand's products", async () => {
    const list = chain({ data: [{ id: "p1", name: "Kojic", product_type: "Night cream", pictures: [{ url: "u" }], template_categories: { name: "Skin" } }] });
    queue(list);
    const out = await listClientProducts("client-1");
    expect(out).toEqual([{ id: "p1", name: "Kojic", categoryName: "Skin", productType: "Night cream", pictureUrl: "u" }]);
    expect(list.calls).toContainEqual(["eq", "client_id", "client-1"]);
    expect(list.calls).toContainEqual(["order", "created_at", { ascending: false }]);
    expect(String(list.arg("select"))).not.toContain("details");
    expect(mockFrom).toHaveBeenCalledTimes(1);

    const one = chain({ data: full });
    queue(one);
    expect((await getClientProduct("client-1", "p1"))?.name).toBe("Kojic");
    expect(one.calls).toContainEqual(["eq", "client_id", "client-1"]);
    expect(one.calls).toContainEqual(["eq", "id", "p1"]);
    queue(chain({ data: null }));
    expect(await getClientProduct("client-1", "nope")).toBeNull();
  });
  it("asks only whether the brand has a product: one id, never the list, and a failed read throws", async () => {
    const some = chain({ data: [{ id: "p1" }] });
    queue(some);
    expect(await clientHasProducts("client-1")).toBe(true);
    expect(some.arg("select")).toBe("id");
    expect(some.calls).toContainEqual(["eq", "client_id", "client-1"]);
    expect(some.calls).toContainEqual(["limit", 1]);
    queue(chain({ data: [] }));
    expect(await clientHasProducts("client-1")).toBe(false);
    const boom = new Error("down");
    queue(chain({ data: null, error: boom }));
    await expect(clientHasProducts("client-1")).rejects.toBe(boom);
  });
  it("adds a product with its brand, agency and author and returns its id", async () => {
    const q = chain({ data: { id: "new-id" } });
    queue(q);
    expect(await addClientProduct({ orgId: "org-1", clientId: "client-1", userId: "user-1", form })).toBe("new-id");
    expect(q.arg("insert")).toMatchObject({ org_id: "org-1", client_id: "client-1", category_id: skinCategory.id, name: "Kojic", product_type: "Night cream", created_by: "user-1", updated_by: "user-1" });
  });
  it("never writes the category when saving changes", async () => {
    const q = chain({ data: { id: "p1" } });
    queue(q);
    expect(await saveClientProduct({ clientId: "client-1", productId: "p1", userId: "user-1", form })).toBe(true);
    const update = q.arg("update") as Record<string, unknown>;
    expect(update).not.toHaveProperty("category_id");
    expect(update).toMatchObject({ name: "Kojic", product_type: "Night cream", updated_by: "user-1" });
    expect(typeof update.updated_at).toBe("string");
    expect(q.calls).toContainEqual(["eq", "client_id", "client-1"]);
    expect(q.calls).toContainEqual(["eq", "id", "p1"]);
  });
  it("writes the product's page with it, and two nulls when it has none", async () => {
    const page = { url: "https://shop.example/p/1", jobId: "7b0f7f0e-3c1a-4f7e-9d55-0c2d9a1b2c3d" };
    const added = chain({ data: { id: "new-id" } });
    const saved = chain({ data: { id: "p1" } });
    const cleared = chain({ data: { id: "p1" } });
    queue(added, saved, cleared);
    await addClientProduct({ orgId: "org-1", clientId: "client-1", userId: "user-1", form: { ...form, page } });
    await saveClientProduct({ clientId: "client-1", productId: "p1", userId: "user-1", form: { ...form, page } });
    await saveClientProduct({ clientId: "client-1", productId: "p1", userId: "user-1", form: { ...form, page: null } });
    expect(added.arg("insert")).toMatchObject({ page_url: page.url, page_job_id: page.jobId });
    expect(saved.arg("update")).toMatchObject({ page_url: page.url, page_job_id: page.jobId });
    expect(cleared.arg("update")).toMatchObject({ page_url: null, page_job_id: null });
  });
  it("lists every picture of this brand's products that came with one page read, and throws when it can't", async () => {
    const q = chain({ data: [{ pictures: [{ url: "a" }, { url: "b" }] }, { pictures: [{ url: "b" }, { url: "c" }] }, { pictures: null }] });
    queue(q);
    expect(await listPicturesOfPage("client-1", "j1")).toEqual(["a", "b", "b", "c"]);
    expect(q.arg("select")).toBe("pictures");
    expect(q.calls).toContainEqual(["eq", "client_id", "client-1"]);
    expect(q.calls).toContainEqual(["eq", "page_job_id", "j1"]);
    const boom = new Error("down");
    queue(chain({ data: null, error: boom }));
    await expect(listPicturesOfPage("client-1", "j1")).rejects.toBe(boom);
  });
  it("answers false when the product isn't this brand's", async () => {
    queue(chain({ data: null }));
    expect(await saveClientProduct({ clientId: "client-1", productId: "p9", userId: "user-1", form })).toBe(false);
  });
  it("turns the name index's error into ProductNameTakenError", async () => {
    queue(chain({ error: { code: "23505", message: "duplicate" } }));
    await expect(addClientProduct({ orgId: "o", clientId: "c", userId: "u", form })).rejects.toBeInstanceOf(ProductNameTakenError);
    queue(chain({ error: { code: "23505", message: "duplicate" } }));
    await expect(saveClientProduct({ clientId: "c", productId: "p", userId: "u", form })).rejects.toBeInstanceOf(ProductNameTakenError);
    queue(chain({ error: { code: "XX", message: "boom" } }));
    await expect(addClientProduct({ orgId: "o", clientId: "c", userId: "u", form })).rejects.toMatchObject({ message: "boom" });
  });
});
