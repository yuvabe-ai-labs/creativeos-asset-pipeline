import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dal", () => ({
  resolveCallerContext: vi.fn(async () => ({ userId: "user-1", orgId: "org-1" })),
  resolveCallerContextOrNull: vi.fn(async () => ({ userId: "user-1" })),
  resolveOrgId: vi.fn(async () => "org-1"),
}));
vi.mock("@/lib/auth/impersonation", () => ({ resolveImpersonationState: vi.fn(async () => ({ isImpersonating: false })) }));
vi.mock("@/lib/db/impersonation-audit", () => ({ logImpersonationEvent: vi.fn(async () => undefined) }));
vi.mock("@/lib/db/clients", () => ({ getClientById: vi.fn(async () => ({ id: "client-1", org_id: "org-1", slug: "acme", name: "Acme" })) }));
const m = vi.hoisted(() => ({ startProductPageRead: vi.fn() }));
vi.mock("@/lib/products/page/start", () => ({ startProductPageRead: m.startProductPageRead, PAGE_COULD_NOT_START: "Couldn't start reading the page. Try again." }));

import { POST } from "./route";

const params = Promise.resolve({ id: "client-1" });
const post = (body: unknown) => POST(new Request("http://test/api/clients/client-1/products/pages", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }), { params });

beforeEach(() => {
  m.startProductPageRead.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/clients/[id]/products/pages", () => {
  it("starts reading the page and answers 202 with its id", async () => {
    m.startProductPageRead.mockResolvedValue({ jobId: "j1" });
    const res = await post({ url: "  https://shop.example/p/night-cream#reviews " });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ jobId: "j1" });
    expect(m.startProductPageRead).toHaveBeenCalledWith({ clientId: "client-1", orgId: "org-1", userId: "user-1", url: "https://shop.example/p/night-cream" });
  });
  it("passes on the read this one replaces and the saved product it is for, when they are ids", async () => {
    m.startProductPageRead.mockResolvedValue({ jobId: "j2" });
    const replaces = "11111111-1111-4111-8111-111111111111";
    const productId = "22222222-2222-4222-8222-222222222222";
    await post({ url: "https://shop.example/p/1", replaces, productId });
    expect(m.startProductPageRead).toHaveBeenLastCalledWith({ clientId: "client-1", orgId: "org-1", userId: "user-1", url: "https://shop.example/p/1", replaces, productId });
    await post({ url: "https://shop.example/p/1", replaces: "not an id", productId: 7 });
    expect(m.startProductPageRead).toHaveBeenLastCalledWith({ clientId: "client-1", orgId: "org-1", userId: "user-1", url: "https://shop.example/p/1" });
  });
  it("refuses anything that is not a link to a page, and starts nothing", async () => {
    for (const body of [{ url: "night cream" }, { url: "ftp://shop.example/p" }, { url: "https://user:pw@shop.example/p" }, { url: "https://localhost/p" }, { url: "" }, { url: 7 }, {}, "not json"]) {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("Paste the link to the product's page.");
    }
    expect(m.startProductPageRead).not.toHaveBeenCalled();
  });
  it("answers 502 with a sentence when the read can't be started", async () => {
    m.startProductPageRead.mockRejectedValue(new Error("no worker"));
    const res = await post({ url: "https://shop.example/p/1" });
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("Couldn't start reading the page. Try again.");
  });
});
