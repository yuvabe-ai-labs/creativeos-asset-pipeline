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

const m = vi.hoisted(() => ({ removeReel: vi.fn(), reelClipMaking: vi.fn() }));
vi.mock("@/lib/db/reels", () => ({ removeReel: m.removeReel, reelClipMaking: m.reelClipMaking }));

import { DELETE } from "./route";

const del = (reelId = U(3)) => DELETE(new NextRequest(`http://localhost/api/clients/client-1/reels/${reelId}`, { method: "DELETE" }), { params: Promise.resolve({ id: "client-1", reelId }) });

beforeEach(() => { vi.clearAllMocks(); as(testOwnerAccess()); m.reelClipMaking.mockResolvedValue(false); });

describe("DELETE /api/clients/[id]/reels/[reelId]", () => {
  it("removes the reel for the caller", async () => {
    m.removeReel.mockResolvedValue("removed");
    expect(await (await del()).json()).toEqual({ ok: true });
    expect(m.removeReel).toHaveBeenCalledWith("client-1", U(3), "user-1");
  });
  it("refuses with 409 while the reel is being written or drawn", async () => {
    m.removeReel.mockResolvedValue("busy");
    const res = await del();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("This reel is still being drawn.");
  });
  it("refuses with 409 CLIP_BUSY while a clip of the reel is being made, and removes nothing", async () => {
    m.reelClipMaking.mockResolvedValue(true);
    const res = await del();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("This reel's clip is still being made.");
    expect(m.reelClipMaking).toHaveBeenCalledWith("client-1", U(3));
    expect(m.removeReel).not.toHaveBeenCalled();
  });
  it("answers 404 for a reel the clip check does not find, without removing", async () => {
    m.reelClipMaking.mockResolvedValue(null);
    expect((await del()).status).toBe(404);
    expect(m.removeReel).not.toHaveBeenCalled();
  });
  it("answers 404 for a reel that is not this brand's, and for an id that is not one", async () => {
    m.removeReel.mockResolvedValue("missing");
    expect((await del()).status).toBe(404);
    expect((await del("nope")).status).toBe(404);
    expect(m.removeReel).toHaveBeenCalledTimes(1);
  });
  it("needs the permission that deleting a script needs", async () => {
    member("generate");
    expect((await del()).status).toBe(403);
    expect(m.removeReel).not.toHaveBeenCalled();
    member("delete");
    m.removeReel.mockResolvedValue("removed");
    expect((await del()).status).toBe(200);
  });
});
