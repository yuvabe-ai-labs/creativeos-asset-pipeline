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
const as = (access: Access) => callerMock.mockResolvedValue({ userId: "user-1", orgId: "org-1", email: "a@b.c", access });

const m = vi.hoisted(() => ({ createReelAvatar: vi.fn() }));
vi.mock("@/lib/reels/clip/avatar", async () => {
  const actual = await vi.importActual<typeof import("@/lib/reels/clip/avatar")>("@/lib/reels/clip/avatar");
  return { ...actual, createReelAvatar: m.createReelAvatar };
});

import { CreditLimitError } from "@/lib/db/credit-transactions";
import { ClipRefused } from "@/lib/reels/clip/refused";
import { POST } from "./route";

const REEL = "55555555-5555-4555-8555-555555555555";
const post = (reelId = REEL) => POST(new NextRequest(`http://localhost/api/clients/client-1/reels/${reelId}/avatar`, { method: "POST" }), { params: Promise.resolve({ id: "client-1", reelId }) });

beforeEach(() => { vi.clearAllMocks(); as(testOwnerAccess()); });

describe("POST /api/clients/[id]/reels/[reelId]/avatar", () => {
  it("answers 201 with the reel's person", async () => {
    m.createReelAvatar.mockResolvedValue({ url: "https://x/p.png", description: "d" });
    const res = await post();
    expect(res.status).toBe(201);
    expect((await res.json()).person).toEqual({ url: "https://x/p.png", description: "d" });
    expect(m.createReelAvatar).toHaveBeenCalledWith({ orgId: "org-1", clientId: "client-1", reelId: REEL, userId: "user-1", userEmail: "a@b.c" });
  });
  it("answers 404 for another brand's reel", async () => {
    m.createReelAvatar.mockRejectedValue(new ClipRefused("Reel not found.", 404));
    expect((await post()).status).toBe(404);
  });
  it("answers 402 with the credit limit's own message", async () => {
    m.createReelAvatar.mockRejectedValue(new CreditLimitError("You are out of credits."));
    const res = await post();
    expect(res.status).toBe(402);
    expect((await res.json()).error).toBe("You are out of credits.");
  });
  it("answers 500 with the sentence when the picture was charged but not set", async () => {
    m.createReelAvatar.mockRejectedValue(new Error("The avatar's picture was made and charged, but could not be set. Open it in Avatars to use it."));
    const res = await post();
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain("charged");
  });
  it("answers 404 for an id that is not a reel's", async () => {
    expect((await post("nope")).status).toBe(404);
    expect(m.createReelAvatar).not.toHaveBeenCalled();
  });
  it("refuses a member without Generate", async () => {
    as(testAccess({ permissions: [], clientIds: ["client-1"] }));
    expect((await post()).status).toBe(403);
    expect(m.createReelAvatar).not.toHaveBeenCalled();
  });
});
