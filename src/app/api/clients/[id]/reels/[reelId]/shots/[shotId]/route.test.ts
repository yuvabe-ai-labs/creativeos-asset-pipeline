import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { testAccess } from "@/lib/permissions/test-fixtures";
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

import { reel, shot } from "@/lib/reels/__tests__/fixtures";
import { SHOTS_CHANGED } from "@/lib/reels/constants";

const m = vi.hoisted(() => { class ReelShotsChangedError extends Error {} return { ReelShotsChangedError, saveShotText: vi.fn(), reelClipMaking: vi.fn(), getReelForRun: vi.fn(), setReelShots: vi.fn(), setReelStatus: vi.fn() }; });
vi.mock("@/lib/db/reels", () => ({ ReelShotsChangedError: m.ReelShotsChangedError, saveShotText: m.saveShotText, reelClipMaking: m.reelClipMaking, getReelForRun: m.getReelForRun, setReelShots: m.setReelShots, setReelStatus: m.setReelStatus }));

import { PATCH, DELETE } from "./route";

const patch = (b: unknown, shotId = U(6)) => PATCH(new NextRequest(`http://localhost/api/clients/client-1/reels/${U(3)}/shots/${shotId}`, { method: "PATCH", body: JSON.stringify(b) }),
  { params: Promise.resolve({ id: "client-1", reelId: U(3), shotId }) });

const del = (shotId = U(2)) => DELETE(new NextRequest(`http://localhost/api/clients/client-1/reels/${U(3)}/shots/${shotId}`, { method: "DELETE" }),
  { params: Promise.resolve({ id: "client-1", reelId: U(3), shotId }) });
const found = (ids: number[] = [1, 2, 3], over: Parameters<typeof reel>[0] = {}) => ({ reel: reel({ id: U(3), clientId: "client-1", status: "ready", shots: ids.map((n) => shot(n, { id: U(n) })), ...over }), orgId: "org-1", pictures: ["a"], createdBy: "u0" });

beforeEach(() => { vi.clearAllMocks(); member("generate"); m.getReelForRun.mockResolvedValue(found()); m.setReelShots.mockResolvedValue(undefined); m.saveShotText.mockResolvedValue("saved"); m.reelClipMaking.mockResolvedValue(false); });

describe("PATCH /api/clients/[id]/reels/[reelId]/shots/[shotId]", () => {
  it("changes one of a shot's words, trimmed", async () => {
    expect(await (await patch({ key: "happens", value: "  She opens the jar " })).json()).toEqual({ ok: true });
    expect(m.saveShotText).toHaveBeenCalledWith("client-1", U(3), U(6), "happens", "She opens the jar");
  });
  it("takes the seconds as a whole number from 1 to 20", async () => {
    expect((await patch({ key: "seconds", value: 4 })).status).toBe(200);
    expect(m.saveShotText).toHaveBeenLastCalledWith("client-1", U(3), U(6), "seconds", 4);
    for (const value of [0, 21, 2.5, "4"]) expect((await patch({ key: "seconds", value })).status).toBe(400);
  });
  it("never changes a shot's label, or anything that is not one of its words", async () => {
    for (const key of ["label", "job", "sketch_url", "id"]) expect((await patch({ key, value: "x" })).status).toBe(400);
    expect((await patch({ key: "happens", value: 3 })).status).toBe(400);
    expect((await patch({ key: "happens", value: "x".repeat(601) })).status).toBe(400);
    expect(m.saveShotText).not.toHaveBeenCalled();
  });
  it("refuses with 409 while the reel's script is being written, so the change is not lost without a word", async () => {
    m.saveShotText.mockResolvedValue("busy");
    const res = await patch({ key: "happens", value: "x" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("This reel is still being written. Change it once the script is in.");
  });
  it("refuses with 409 CLIP_BUSY while a clip of the reel is being made, and saves nothing", async () => {
    m.reelClipMaking.mockResolvedValue(true);
    const res = await patch({ key: "happens", value: "x" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("This reel's clip is still being made.");
    expect(m.reelClipMaking).toHaveBeenCalledWith("client-1", U(3));
    expect(m.saveShotText).not.toHaveBeenCalled();
  });
  it("answers 404 for a reel that is not this brand's, without saving", async () => {
    m.reelClipMaking.mockResolvedValue(null);
    expect((await patch({ key: "happens", value: "x" })).status).toBe(404);
    expect(m.saveShotText).not.toHaveBeenCalled();
  });
  it("answers 404 for a shot or a reel that is not this brand's", async () => {
    m.saveShotText.mockResolvedValue("missing");
    expect((await patch({ key: "happens", value: "x" })).status).toBe(404);
    expect((await patch({ key: "happens", value: "x" }, "nope")).status).toBe(404);
  });
  it("needs the permission that changing work needs (Generate)", async () => {
    member("delete");
    expect((await patch({ key: "happens", value: "x" })).status).toBe(403);
  });
});

describe("DELETE /api/clients/[id]/reels/[reelId]/shots/[shotId]", () => {
  it("removes the middle of three by setting the other two in order", async () => {
    const res = await del(U(2));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(m.setReelShots).toHaveBeenCalledWith(U(3), [U(1), U(3)], U(2));
  });
  it("answers 409 when a shot was added while this one was being removed", async () => {
    m.setReelShots.mockRejectedValue(new m.ReelShotsChangedError("x"));
    const res = await del(U(2));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(SHOTS_CHANGED);
  });
  it("keeps the reel's only shot", async () => {
    m.getReelForRun.mockResolvedValue(found([2]));
    const res = await del(U(2));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("A reel keeps at least one shot.");
    expect(m.setReelShots).not.toHaveBeenCalled();
  });
  it("answers 404 for a shot that is not this reel's, a reel of another brand, or a reel that is gone", async () => {
    expect((await del(U(9))).status).toBe(404);
    m.getReelForRun.mockResolvedValue(found([1, 2, 3], { clientId: "client-9" }));
    expect((await del()).status).toBe(404);
    m.getReelForRun.mockResolvedValue(null);
    expect((await del()).status).toBe(404);
    expect(m.setReelShots).not.toHaveBeenCalled();
  });
  it("removes a shot from a board that needs a fix, and the board is ready again when every sketch left is drawn", async () => {
    const drawn = { status: "ready" as const, url: "u", error: null };
    const failed = { status: "failed" as const, url: null, error: "x" };
    m.getReelForRun.mockResolvedValue(found([1, 2, 3], { status: "failed", shots: [shot(1, { id: U(1), sketch: drawn }), shot(2, { id: U(2), sketch: failed }), shot(3, { id: U(3), sketch: drawn })] }));
    expect((await del(U(2))).status).toBe(200);
    expect(m.setReelShots).toHaveBeenCalledWith(U(3), [U(1), U(3)], U(2));
    expect(m.setReelStatus).toHaveBeenCalledWith(U(3), "ready");
  });
  it("leaves the board needing a fix when another sketch is still not drawn, and never touches a ready board's state", async () => {
    const drawn = { status: "ready" as const, url: "u", error: null };
    const failed = { status: "failed" as const, url: null, error: "x" };
    m.getReelForRun.mockResolvedValue(found([1, 2, 3], { status: "failed", shots: [shot(1, { id: U(1), sketch: drawn }), shot(2, { id: U(2), sketch: failed }), shot(3, { id: U(3), sketch: failed })] }));
    expect((await del(U(2))).status).toBe(200);
    expect(m.setReelStatus).not.toHaveBeenCalled();
    m.getReelForRun.mockResolvedValue(found());
    expect((await del(U(2))).status).toBe(200);
    expect(m.setReelStatus).not.toHaveBeenCalled();
  });
  it("refuses with 409 while a clip is being made, even on a board that needs a fix", async () => {
    m.getReelForRun.mockResolvedValue(found([1, 2, 3], { status: "failed", clips: [{ status: "making" }] as never }));
    expect((await del()).status).toBe(409);
    expect(m.setReelShots).not.toHaveBeenCalled();
  });
  it("refuses with 409 when the board is not ready", async () => {
    m.getReelForRun.mockResolvedValue(found([1, 2, 3], { status: "drawing" }));
    const res = await del();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Wait until this board is ready.");
    expect(m.setReelShots).not.toHaveBeenCalled();
  });
  it("needs the Edit permission", async () => {
    member("delete");
    expect((await del()).status).toBe(403);
  });
});
