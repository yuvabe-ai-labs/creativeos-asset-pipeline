import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { testAccess, testOwnerAccess } from "@/lib/permissions/test-fixtures";
import type { Access } from "@/lib/permissions/model";

vi.mock("server-only", () => ({}));
const { callerMock } = vi.hoisted(() => ({ callerMock: vi.fn() }));
vi.mock("@/lib/dal", () => ({ resolveCallerContext: callerMock, resolveOrgId: vi.fn(async () => "org-1") }));
vi.mock("@/lib/auth/impersonation", () => ({ resolveImpersonationState: vi.fn(async () => ({ isImpersonating: false })) }));
vi.mock("@/lib/db/impersonation-audit", () => ({ logImpersonationEvent: vi.fn(async () => undefined) }));
vi.mock("@/lib/db/clients", () => ({ getClientById: vi.fn(async () => ({ id: "client-1", name: "Acme", org_id: "org-1" })) }));
const as = (access: Access) => callerMock.mockResolvedValue({ userId: "user-1", orgId: "org-1", access });
const member = (...permissions: Array<"generate" | "delete">) => as(testAccess({ permissions, clientIds: ["client-1"] }));
const U = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

import { i1, i2, i3, night, product, skin } from "@/lib/reels/__tests__/fixtures";

const m = vi.hoisted(() => ({
  getClientProduct: vi.fn(), getTemplateCategoryOnly: vi.fn(), listConceptsOfCategory: vi.fn(), countReelsInBatch: vi.fn(), listReelRows: vi.fn(), countReelsOfIdeas: vi.fn(),
  ideasFromPicks: vi.fn(), startReels: vi.fn(), sketchPrice: vi.fn(), personPrice: vi.fn(), availableCredits: vi.fn(),
}));
vi.mock("@/lib/db/products", () => ({ getClientProduct: m.getClientProduct }));
vi.mock("@/lib/db/templates", () => ({ getTemplateCategoryOnly: m.getTemplateCategoryOnly }));
vi.mock("@/lib/db/reels", () => ({ listConceptsOfCategory: m.listConceptsOfCategory, countReelsInBatch: m.countReelsInBatch, listReelRows: m.listReelRows, countReelsOfIdeas: m.countReelsOfIdeas }));
vi.mock("@/lib/reels/ideas/status", () => ({ ideasFromPicks: m.ideasFromPicks }));
vi.mock("@/lib/reels/board/start", () => ({ startReels: m.startReels }));
vi.mock("@/lib/reels/board/price", () => ({ sketchPrice: m.sketchPrice, personPrice: m.personPrice }));
vi.mock("@/lib/billing/available", () => ({ availableCredits: m.availableCredits }));

import { GET, POST } from "./route";

const params = Promise.resolve({ id: "client-1" });
const concept = { ...night, id: U(2) };
const picks = (n: number) => [U(5), U(6), U(7)].slice(0, n).map((ideaId) => ({ jobId: U(4), ideaId }));
const body = (over: Record<string, unknown> = {}) => ({ productId: U(1), conceptId: U(2), picks: picks(3), ...over });
const post = (b: unknown) => POST(new NextRequest("http://localhost/api/clients/client-1/reels", { method: "POST", body: JSON.stringify(b) }), { params });

beforeEach(() => {
  vi.clearAllMocks();
  as(testOwnerAccess());
  m.getClientProduct.mockResolvedValue(product);
  m.getTemplateCategoryOnly.mockResolvedValue({ ...skin, active: true });
  m.listConceptsOfCategory.mockResolvedValue([concept]);
  m.ideasFromPicks.mockResolvedValue([i1, i2, i3]);
  m.countReelsInBatch.mockResolvedValue(0);
  m.countReelsOfIdeas.mockResolvedValue(0);
  m.sketchPrice.mockResolvedValue(12);
  m.personPrice.mockResolvedValue(0);
  m.availableCredits.mockResolvedValue(1000);
  m.startReels.mockResolvedValue({ batchId: U(9), reelIds: ["r1", "r2", "r3"] });
});

describe("POST /api/clients/[id]/reels", () => {
  it("starts one reel per ticked idea and answers 201 with their page", async () => {
    const res = await post(body());
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ batchId: U(9) });
    expect(m.ideasFromPicks).toHaveBeenCalledWith("client-1", U(1), U(2), picks(3));
    expect(m.startReels).toHaveBeenCalledWith({ orgId: "org-1", clientId: "client-1", userId: "user-1", batchId: null, product, concept, ideas: [i1, i2, i3] });
    // A person on screen: the reel's avatar is one more picture every sketch is drawn from (D715).
    expect(m.sketchPrice).toHaveBeenCalledWith(product.pictures.length + 1);
  });
  it("counts each reel's avatar in what the credits must cover, and refuses when its price is not known", async () => {
    // 3 reels × 6 shots × 12 = 216, and 3 avatars × 30 = 90: 306 in all.
    m.personPrice.mockResolvedValue(30);
    m.availableCredits.mockResolvedValue(300);
    expect((await post(body())).status).toBe(402);
    m.availableCredits.mockResolvedValue(306);
    expect((await post(body())).status).toBe(201);
    m.personPrice.mockResolvedValue(null);
    expect((await post(body())).status).toBe(502);
  });
  it("a concept with nobody on screen has no avatar: the product's pictures alone, and no avatar price needed", async () => {
    m.listConceptsOfCategory.mockResolvedValue([{ ...concept, onScreen: "none" }]);
    m.personPrice.mockResolvedValue(null);
    expect((await post(body())).status).toBe(201);
    expect(m.sketchPrice).toHaveBeenCalledWith(product.pictures.length);
  });
  it("refuses ideas that are not this brand's, this product's or this concept's, and creates nothing", async () => {
    m.ideasFromPicks.mockResolvedValue(null);
    const res = await post(body());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Those ideas are no longer available. Write ideas again.");
    expect(m.startReels).not.toHaveBeenCalled();
  });
  it("starts an idea that breaks a rule like any other: its row said so and the person chose it", async () => {
    const broken = { ...i2, breaks: skin.rules[0] };
    m.ideasFromPicks.mockResolvedValue([i1, broken]);
    const res = await post(body({ picks: picks(2) }));
    expect(res.status).toBe(201);
    expect(m.startReels.mock.calls[0][0].ideas).toEqual([i1, broken]);
  });
  it("refuses ideas that already have their reels (a second press of Next), and creates and charges nothing more", async () => {
    m.countReelsOfIdeas.mockResolvedValue(3);
    const res = await post(body());
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("These ideas already have their boards.");
    expect(m.countReelsOfIdeas).toHaveBeenCalledWith("client-1", [U(5), U(6), U(7)]);
    expect(m.startReels).not.toHaveBeenCalled();
  });
  it("refuses a fourth reel on a page", async () => {
    m.countReelsInBatch.mockResolvedValue(2);
    const res = await post(body({ picks: picks(2), batchId: U(8) }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("A page holds up to 3 reels.");
    expect(m.countReelsInBatch).toHaveBeenCalledWith("client-1", U(8));
    expect(m.startReels).not.toHaveBeenCalled();
  });
  it("refuses a page that is not this brand's", async () => {
    const res = await post(body({ picks: picks(1), batchId: U(8) }));
    expect(res.status).toBe(404);
    expect(m.startReels).not.toHaveBeenCalled();
  });
  it("adds to a page that has room, keeping its id", async () => {
    m.countReelsInBatch.mockResolvedValue(1);
    m.ideasFromPicks.mockResolvedValue([i1, i2]);
    expect((await post(body({ picks: picks(2), batchId: U(8) }))).status).toBe(201);
    expect(m.startReels.mock.calls[0][0].batchId).toBe(U(8));
  });
  it("refuses, starting nothing, when the credits cover only some of the boards", async () => {
    m.availableCredits.mockResolvedValue(150);
    const res = await post(body());
    expect(res.status).toBe(402);
    expect((await res.json()).error).toBe("Your credits cover 2 of 3 boards. Untick 1 to go on.");
    expect(m.startReels).not.toHaveBeenCalled();
  });
  it("starts when no credit limit applies", async () => {
    m.availableCredits.mockResolvedValue(null);
    expect((await post(body())).status).toBe(201);
  });
  it("refuses when a sketch has no price, never drawing for free", async () => {
    m.sketchPrice.mockResolvedValue(null);
    expect((await post(body())).status).toBe(502);
    expect(m.startReels).not.toHaveBeenCalled();
  });
  it("answers 404 for a product of another brand, and for a concept this product is not offered", async () => {
    m.getClientProduct.mockResolvedValueOnce(null);
    expect((await post(body())).status).toBe(404);
    m.listConceptsOfCategory.mockResolvedValue([{ ...concept, productTypes: ["sunscreen"] }]);
    expect((await post(body())).status).toBe(404);
    expect(m.startReels).not.toHaveBeenCalled();
  });
  it("refuses no picks, four picks, the same idea twice, and ids that are not ids", async () => {
    for (const bad of [{ picks: [] }, { picks: [...picks(3), { jobId: U(4), ideaId: "x" }] }, { picks: [picks(1)[0], picks(1)[0]] }, { productId: "p1" }, { batchId: "b" }]) {
      expect((await post(body(bad))).status).toBe(400);
    }
    expect(m.getClientProduct).not.toHaveBeenCalled();
  });
  it("needs the Generate permission", async () => {
    member("delete");
    expect((await post(body())).status).toBe(403);
    expect(m.startReels).not.toHaveBeenCalled();
  });
});

describe("GET /api/clients/[id]/reels", () => {
  it("lists this brand's reels for the caller", async () => {
    m.listReelRows.mockResolvedValue([{ id: "r1" }]);
    const res = await GET(new NextRequest("http://localhost/api/clients/client-1/reels"), { params });
    expect(await res.json()).toEqual({ reels: [{ id: "r1" }] });
    expect(m.listReelRows).toHaveBeenCalledWith({ clientIds: ["client-1"], orgId: "org-1", userId: "user-1" });
  });
});
