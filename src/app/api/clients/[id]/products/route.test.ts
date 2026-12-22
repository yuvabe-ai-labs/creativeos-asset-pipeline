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
  return { ProductNameTakenError, listClientProducts: vi.fn(), addClientProduct: vi.fn(), getTemplateCategoryOnly: vi.fn() };
});
vi.mock("@/lib/db/products", () => ({ ProductNameTakenError: m.ProductNameTakenError, listClientProducts: m.listClientProducts, addClientProduct: m.addClientProduct }));
vi.mock("@/lib/db/templates", () => ({ getTemplateCategoryOnly: m.getTemplateCategoryOnly }));
const page = vi.hoisted(() => ({ getProductPageStatus: vi.fn(), prunePageRead: vi.fn() }));
vi.mock("@/lib/products/page/status", () => ({ getProductPageStatus: page.getProductPageStatus }));
vi.mock("@/lib/products/page/prune", () => ({ prunePageRead: page.prunePageRead }));
const JOB = "7b0f7f0e-3c1a-4f7e-9d55-0c2d9a1b2c3d";

import { GET, POST } from "./route";

const params = Promise.resolve({ id: "client-1" });
const PIC = "https://s/clients/client-1/products/a.jpg";
const body = (over: Record<string, unknown> = {}) => ({ categoryId: skinCategory.id, name: "Kojic", productType: "Night cream", pictures: [{ url: PIC }], details: emptyDetails(), ...over });
const post = (b: unknown) => POST(new NextRequest("http://localhost/api/clients/client-1/products", { method: "POST", body: JSON.stringify(b) }), { params });

beforeEach(() => {
  vi.clearAllMocks();
  m.getTemplateCategoryOnly.mockResolvedValue({ ...skinCategory, active: true });
  m.addClientProduct.mockResolvedValue("new-id");
});

describe("/api/clients/[id]/products", () => {
  it("lists this brand's products", async () => {
    m.listClientProducts.mockResolvedValue([{ id: "p1" }]);
    const res = await GET(new NextRequest("http://localhost/api/clients/client-1/products"), { params });
    expect(await res.json()).toEqual({ products: [{ id: "p1" }] });
    expect(m.listClientProducts).toHaveBeenCalledWith("client-1");
  });
  it("adds a product and answers 201 with its id", async () => {
    const res = await post(body());
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: "new-id" });
    expect(m.addClientProduct).toHaveBeenCalledWith({ orgId: "org-1", clientId: "client-1", userId: "user-1", form: expect.objectContaining({ name: "Kojic", categoryId: skinCategory.id }) });
  });
  it("refuses a body that does not parse, with the schema's own message", async () => {
    const res = await post(body({ name: "  " }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Give the product a name.");
    expect(m.addClientProduct).not.toHaveBeenCalled();
  });
  it("refuses a category id that is not a uuid, without asking the database", async () => {
    const res = await post(body({ categoryId: "skin" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("That kind of product isn't supported yet.");
    expect(m.getTemplateCategoryOnly).not.toHaveBeenCalled();
    expect(m.addClientProduct).not.toHaveBeenCalled();
  });
  it("refuses a picture from another brand", async () => {
    const res = await post(body({ pictures: [{ url: "https://s/clients/client-2/products/a.jpg" }] }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Add the pictures again.");
    expect(m.addClientProduct).not.toHaveBeenCalled();
  });
  it("refuses a category that is switched off, and a product type the category doesn't list", async () => {
    m.getTemplateCategoryOnly.mockResolvedValue({ ...skinCategory, active: false });
    let res = await post(body());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("That kind of product isn't supported yet.");
    m.getTemplateCategoryOnly.mockResolvedValue(null);
    res = await post(body());
    expect((await res.json()).error).toBe("That kind of product isn't supported yet.");
    m.getTemplateCategoryOnly.mockResolvedValue({ ...skinCategory, active: true });
    res = await post(body({ productType: "Lipstick" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Pick the product type.");
    expect(m.addClientProduct).not.toHaveBeenCalled();
  });
  it("drops details the category doesn't ask for, without refusing", async () => {
    const details = { ...emptyDetails(), fixed: { what_it_is: { value: " Cream ", source: "you", found: "" }, nope: { value: "x", source: "you", found: "" } } };
    const res = await post(body({ details }));
    expect(res.status).toBe(201);
    const saved = m.addClientProduct.mock.calls[0][0].form.details;
    expect(saved.fixed).toEqual({ what_it_is: { value: "Cream", source: "you", found: "" } });
  });
  it("never keeps an answer to a detail the category does not have, and passes no stored details", async () => {
    const details = { ...emptyDetails(), variable: { skin_type: { values: [{ value: "Injected", source: "you", }], removed: [] } } };
    const res = await post(body({ details }));
    expect(res.status).toBe(201);
    expect(m.addClientProduct.mock.calls[0][0].form.details.variable.skin_type).toBeUndefined();
  });
  it("answers 409 when the brand already has a product of that name", async () => {
    m.addClientProduct.mockRejectedValue(new m.ProductNameTakenError());
    const res = await post(body());
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("This brand already has a product with that name.");
  });
  it("adds a product with its page, keeping the address the page read itself holds", async () => {
    page.getProductPageStatus.mockResolvedValue({ status: "succeeded", url: "https://shop.example/p/real", pictures: [], hasWords: true });
    const res = await post(body({ page: { url: "https://elsewhere.example/typed", jobId: JOB } }));
    expect(res.status).toBeLessThan(300);
    expect(page.getProductPageStatus).toHaveBeenCalledWith(JOB, "client-1");
    expect(m.addClientProduct).toHaveBeenCalledWith({ orgId: "org-1", clientId: "client-1", userId: "user-1", form: expect.objectContaining({ page: { url: "https://shop.example/p/real", jobId: JOB } }) });
  });
  it("refuses a page that is another brand's read, and writes nothing", async () => {
    page.getProductPageStatus.mockResolvedValue(null);
    const res = await post(body({ page: { url: "https://shop.example/p", jobId: JOB } }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Press Get pictures again.");
    expect(m.addClientProduct).not.toHaveBeenCalled();
  });
  it("writes no page for a product without one, and never asks about a page", async () => {
    await post(body());
    expect(m.addClientProduct.mock.calls[0][0].form.page).toBeNull();
    expect(page.getProductPageStatus).not.toHaveBeenCalled();
  });
  it("once the product is stored, drops the page's pictures that were not chosen; a failure there never fails the save", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    page.getProductPageStatus.mockResolvedValue({ status: "succeeded", url: "https://shop.example/p/real", pictures: [], hasWords: true });
    page.prunePageRead.mockResolvedValue(undefined);
    expect((await post(body({ page: { url: "https://shop.example/p/real", jobId: JOB } }))).status).toBeLessThan(300);
    expect(page.prunePageRead).toHaveBeenCalledWith("client-1", JOB);
    expect(m.addClientProduct.mock.invocationCallOrder[0]).toBeLessThan(page.prunePageRead.mock.invocationCallOrder[0]);
    page.prunePageRead.mockRejectedValue(new Error("db down"));
    expect((await post(body({ page: { url: "https://shop.example/p/real", jobId: JOB } }))).status).toBeLessThan(300);
  });
  it("drops nothing when the product has no page, or was not stored", async () => {
    await post(body());
    page.getProductPageStatus.mockResolvedValue({ status: "succeeded", url: "https://shop.example/p/real", pictures: [], hasWords: true });
    m.addClientProduct.mockRejectedValue(new m.ProductNameTakenError());
    expect((await post(body({ page: { url: "https://shop.example/p/real", jobId: JOB } }))).status).toBe(409);
    expect(page.prunePageRead).not.toHaveBeenCalled();
  });
});
