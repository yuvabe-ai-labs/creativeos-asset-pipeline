import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { skinCategory } from "@/lib/products/__tests__/fixtures";
import { emptyDetails } from "@/lib/products/answers";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dal", () => ({
  resolveCallerContext: vi.fn(async () => ({ userId: "user-1", platformRole: "member", orgId: "org-1", mustChangePassword: false })),
  resolveOrgId: vi.fn(async () => "org-1"),
}));
vi.mock("@/lib/auth/impersonation", () => ({ resolveImpersonationState: vi.fn(async () => ({ isImpersonating: false })) }));
vi.mock("@/lib/db/impersonation-audit", () => ({ logImpersonationEvent: vi.fn(async () => undefined) }));
vi.mock("@/lib/db/clients", () => ({ getClientById: vi.fn(async () => ({ id: "client-1", name: "Acme", org_id: "org-1" })) }));
vi.mock("@/lib/storage", () => ({ isProductPictureUrl: (url: string, clientId: string) => url.startsWith(`https://s/clients/${clientId}/products/`) }));

const m = vi.hoisted(() => {
  class ProductNameTakenError extends Error {}
  return { ProductNameTakenError, getClientProduct: vi.fn(), saveClientProduct: vi.fn(), getTemplateCategoryOnly: vi.fn() };
});
vi.mock("@/lib/db/products", () => ({ ProductNameTakenError: m.ProductNameTakenError, getClientProduct: m.getClientProduct, saveClientProduct: m.saveClientProduct }));
vi.mock("@/lib/db/templates", () => ({ getTemplateCategoryOnly: m.getTemplateCategoryOnly }));
const page = vi.hoisted(() => ({ getProductPageStatus: vi.fn(), prunePageRead: vi.fn() }));
vi.mock("@/lib/products/page/status", () => ({ getProductPageStatus: page.getProductPageStatus }));
vi.mock("@/lib/products/page/prune", () => ({ prunePageRead: page.prunePageRead }));
const JOB = "7b0f7f0e-3c1a-4f7e-9d55-0c2d9a1b2c3d";

import { GET, PATCH } from "./route";

const PID = "2b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b";
const OTHER_CAT = "33333333-3333-4333-8333-333333333333";
const PIC = "https://s/clients/client-1/products/a.jpg";
const params = (productId = PID) => Promise.resolve({ id: "client-1", productId });
const stored = { id: PID, clientId: "client-1", categoryId: skinCategory.id, name: "Kojic", productType: "Night cream", pictures: [{ url: PIC }], details: emptyDetails() };
const body = (over: Record<string, unknown> = {}) => ({ categoryId: skinCategory.id, name: "Kojic 2", productType: "Serum", pictures: [{ url: PIC }], details: emptyDetails(), ...over });
const get = (productId?: string) => GET(new NextRequest("http://localhost/x"), { params: params(productId) });
const patch = (b: unknown, productId?: string) => PATCH(new NextRequest("http://localhost/x", { method: "PATCH", body: JSON.stringify(b) }), { params: params(productId) });

beforeEach(() => {
  vi.clearAllMocks();
  m.getClientProduct.mockResolvedValue(stored);
  m.getTemplateCategoryOnly.mockResolvedValue({ ...skinCategory, active: false });
  m.saveClientProduct.mockResolvedValue(true);
});

describe("/api/clients/[id]/products/[productId]", () => {
  it("reads a product", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect((await res.json()).product.name).toBe("Kojic");
    expect(m.getClientProduct).toHaveBeenCalledWith("client-1", PID);
  });
  it("answers 404 for a product of another brand, on GET and PATCH", async () => {
    m.getClientProduct.mockResolvedValue(null);
    let res = await get();
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("Not found");
    res = await patch(body());
    expect(res.status).toBe(404);
    m.getClientProduct.mockClear();
    res = await get("not-a-uuid");
    expect(res.status).toBe(404);
    res = await patch(body(), "not-a-uuid");
    expect(res.status).toBe(404);
    expect(m.getClientProduct).not.toHaveBeenCalled();
    expect(m.saveClientProduct).not.toHaveBeenCalled();
  });
  it("saves changes and answers ok, even when the category is switched off since", async () => {
    const res = await patch(body());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(m.saveClientProduct).toHaveBeenCalledWith({ clientId: "client-1", productId: PID, userId: "user-1", form: expect.objectContaining({ name: "Kojic 2", productType: "Serum" }) });
  });
  it("saving a product keeps its answers to details the category no longer asks", async () => {
    const old = { fixed: { routine_step: { value: "Night, last", source: "you" as const, found: "" } },
      variable: { skin_type: { values: [{ value: "Dry", source: "pictures" as const }], removed: [] } }, own: { name: false, productType: false } };
    m.getClientProduct.mockResolvedValue({ ...stored, details: old });
    const injected = { ...emptyDetails(), variable: { skin_type: { values: [{ value: "Injected", source: "you" as const }], removed: [] } } };
    const res = await patch(body({ details: injected }));
    expect(res.status).toBe(200);
    const form = m.saveClientProduct.mock.calls[0][0].form;
    expect(form.details.variable.skin_type).toEqual(old.variable.skin_type);
    expect(form.details.fixed.routine_step).toEqual(old.fixed.routine_step);
  });
  it("keeps the stored category on PATCH even when the body names another", async () => {
    const res = await patch(body({ categoryId: OTHER_CAT }));
    expect(res.status).toBe(200);
    expect(m.getTemplateCategoryOnly).toHaveBeenCalledWith(skinCategory.id);
    expect(m.saveClientProduct.mock.calls[0][0].form.categoryId).toBe(skinCategory.id);
  });
  it("refuses a picture from another brand and a product type the category doesn't list", async () => {
    let res = await patch(body({ pictures: [{ url: "https://s/clients/client-2/products/a.jpg" }] }));
    expect((await res.json()).error).toBe("Add the pictures again.");
    res = await patch(body({ productType: "Lipstick" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Pick the product type.");
    expect(m.saveClientProduct).not.toHaveBeenCalled();
  });
  it("answers 404 when the product is gone by the time it is saved, and 409 for a taken name", async () => {
    m.saveClientProduct.mockResolvedValueOnce(false);
    expect((await patch(body())).status).toBe(404);
    m.saveClientProduct.mockRejectedValueOnce(new m.ProductNameTakenError());
    const res = await patch(body());
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("This brand already has a product with that name.");
  });
  it("saves a product with its page, keeping the address the page read itself holds", async () => {
    page.getProductPageStatus.mockResolvedValue({ status: "succeeded", url: "https://shop.example/p/real", pictures: [], hasWords: true });
    const res = await patch(body({ page: { url: "https://elsewhere.example/typed", jobId: JOB } }));
    expect(res.status).toBeLessThan(300);
    expect(page.getProductPageStatus).toHaveBeenCalledWith(JOB, "client-1");
    expect(m.saveClientProduct).toHaveBeenCalledWith({ clientId: "client-1", productId: PID, userId: "user-1", form: expect.objectContaining({ page: { url: "https://shop.example/p/real", jobId: JOB } }) });
  });
  it("refuses a page that is another brand's read, and writes nothing", async () => {
    page.getProductPageStatus.mockResolvedValue(null);
    const res = await patch(body({ page: { url: "https://shop.example/p", jobId: JOB } }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Press Get pictures again.");
    expect(m.saveClientProduct).not.toHaveBeenCalled();
  });
  it("writes no page for a product without one, and never asks about a page", async () => {
    await patch(body());
    expect(m.saveClientProduct.mock.calls[0][0].form.page).toBeNull();
    expect(page.getProductPageStatus).not.toHaveBeenCalled();
  });
  it("once the product is stored, drops the page's pictures that were not chosen; a failure there never fails the save", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    page.getProductPageStatus.mockResolvedValue({ status: "succeeded", url: "https://shop.example/p/real", pictures: [], hasWords: true });
    page.prunePageRead.mockResolvedValue(undefined);
    expect((await patch(body({ page: { url: "https://shop.example/p/real", jobId: JOB } }))).status).toBeLessThan(300);
    expect(page.prunePageRead).toHaveBeenCalledWith("client-1", JOB);
    expect(m.saveClientProduct.mock.invocationCallOrder[0]).toBeLessThan(page.prunePageRead.mock.invocationCallOrder[0]);
    page.prunePageRead.mockRejectedValue(new Error("db down"));
    expect((await patch(body({ page: { url: "https://shop.example/p/real", jobId: JOB } }))).status).toBeLessThan(300);
  });
  it("drops nothing when the product has no page, or was not stored", async () => {
    await patch(body());
    page.getProductPageStatus.mockResolvedValue({ status: "succeeded", url: "https://shop.example/p/real", pictures: [], hasWords: true });
    m.saveClientProduct.mockRejectedValue(new m.ProductNameTakenError());
    expect((await patch(body({ page: { url: "https://shop.example/p/real", jobId: JOB } }))).status).toBe(409);
    expect(page.prunePageRead).not.toHaveBeenCalled();
  });
});
