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

import { reel, shot } from "@/lib/reels/__tests__/fixtures";
import { SHOTS_CHANGED } from "@/lib/reels/constants";

const m = vi.hoisted(() => {
  class ReelBusyError extends Error {}
  class ReelShotsChangedError extends Error {}
  return { ReelBusyError, ReelShotsChangedError, getReelForRun: vi.fn(), insertReelShot: vi.fn(), setReelShots: vi.fn(), startDraw: vi.fn(), sketchPrice: vi.fn(),
    availableCredits: vi.fn(), scriptInput: vi.fn(), writeShot: vi.fn() };
});
vi.mock("@/lib/db/reels", () => ({ ReelShotsChangedError: m.ReelShotsChangedError, getReelForRun: m.getReelForRun, insertReelShot: m.insertReelShot, setReelShots: m.setReelShots }));
vi.mock("@/lib/reels/board/add", () => ({ writeShot: m.writeShot }));
vi.mock("@/lib/reels/board/run", () => ({ scriptInput: m.scriptInput }));
vi.mock("@/lib/reels/board/start", () => ({ startDraw: m.startDraw, ReelBusyError: m.ReelBusyError }));
vi.mock("@/lib/reels/board/price", () => ({ sketchPrice: m.sketchPrice }));
vi.mock("@/lib/billing/available", () => ({ availableCredits: m.availableCredits }));

import { POST, PUT } from "./route";

const REEL = U(3);
const url = `http://localhost/api/clients/client-1/reels/${REEL}/shots`;
const ctx = { params: Promise.resolve({ id: "client-1", reelId: REEL }) };
const post = (b: unknown) => POST(new NextRequest(url, { method: "POST", body: JSON.stringify(b) }), ctx);
const put = (b: unknown) => PUT(new NextRequest(url, { method: "PUT", body: JSON.stringify(b) }), ctx);
const three = [1, 2, 3].map((n) => shot(n, { id: U(n) }));
const found = (over: Parameters<typeof reel>[0] = {}) => ({ reel: reel({ id: REEL, clientId: "client-1", status: "ready", shots: three, ...over }), orgId: "org-1", pictures: ["a", "b"], createdBy: "u0" });
const NEW = U(7);
const written = { ...three[0].text, happens: "New" };

beforeEach(() => {
  vi.clearAllMocks();
  as(testOwnerAccess());
  m.getReelForRun.mockResolvedValue(found());
  m.sketchPrice.mockResolvedValue(12);
  m.availableCredits.mockResolvedValue(1000);
  m.startDraw.mockResolvedValue(undefined);
  m.scriptInput.mockResolvedValue({ reel: found().reel, maySay: [], rules: [], details: [] });
  m.writeShot.mockResolvedValue({ text: written });
  m.insertReelShot.mockResolvedValue(NEW);
  m.setReelShots.mockResolvedValue(undefined);
});

describe("POST /api/clients/[id]/reels/[reelId]/shots", () => {
  it("writes the shot from the note, inserts it at the place and draws it", async () => {
    const res = await post({ at: 1, note: "  A close-up of the lid  " });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true, shotId: NEW });
    expect(m.writeShot.mock.calls[0][1]).toBe(1);
    expect(m.writeShot.mock.calls[0][2]).toBe("A close-up of the lid");
    expect(m.writeShot.mock.calls[0][3]).toEqual({ recordFor: { orgId: "org-1", clientId: "client-1", userId: "user-1" } });
    expect(m.insertReelShot).toHaveBeenCalledWith({ orgId: "org-1", reelId: REEL, at: 1, text: written, ids: [U(1), U(2), U(3)] });
    expect(m.startDraw).toHaveBeenCalledWith({ clientId: "client-1", reelId: REEL, userId: "user-1", shotIds: [NEW] });
    expect(m.insertReelShot.mock.invocationCallOrder[0]).toBeLessThan(m.startDraw.mock.invocationCallOrder[0]);
  });
  it("still answers 202 with the shot's id when its sketch cannot be started", async () => {
    m.startDraw.mockRejectedValue(new m.ReelBusyError("busy"));
    const res = await post({ at: 3, note: "A close-up" });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true, shotId: NEW });
    m.startDraw.mockRejectedValue(new Error("not started"));
    expect((await post({ at: 3, note: "A close-up" })).status).toBe(202);
  });
  it("a refusal says why and writes and draws nothing", async () => {
    m.writeShot.mockResolvedValue({ refused: "That would claim a result the product may not claim." });
    const res = await post({ at: 0, note: "Say it clears acne" });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toBe("That would claim a result the product may not claim.");
    expect(m.insertReelShot).not.toHaveBeenCalled();
    expect(m.startDraw).not.toHaveBeenCalled();
  });
  it("refuses an empty note, a negative place, and a place past the end", async () => {
    expect((await post({ at: 0, note: "   " })).status).toBe(400);
    expect((await post({ at: -1, note: "x" })).status).toBe(400);
    expect((await post({ at: 4, note: "x" })).status).toBe(400);
    expect(m.writeShot).not.toHaveBeenCalled();
  });
  it("refuses with 409 when the board is not ready or a clip is being made", async () => {
    m.getReelForRun.mockResolvedValue(found({ status: "drawing" }));
    expect((await post({ at: 0, note: "x" })).status).toBe(409);
    const making = { id: "gen-1", finish: null, sent: null, steps: [], resolution: null, status: "making" as const, error: null, modelId: "m", shape: "9:16" as const, seconds: 18, videoUrl: null,
      avatar: null, skipped: [], version: null, createdAt: "2026-12-22T00:00:00Z" };
    m.getReelForRun.mockResolvedValue(found({ clips: [making] }));
    expect((await post({ at: 0, note: "x" })).status).toBe(409);
    expect(m.writeShot).not.toHaveBeenCalled();
  });
  it("looks at the board again after the model call: no longer ready → 409, nothing inserted or drawn", async () => {
    m.getReelForRun.mockResolvedValueOnce(found()).mockResolvedValueOnce(found({ status: "drawing" }));
    expect((await post({ at: 1, note: "x" })).status).toBe(409);
    expect(m.insertReelShot).not.toHaveBeenCalled();
    expect(m.startDraw).not.toHaveBeenCalled();
    m.getReelForRun.mockResolvedValueOnce(found()).mockResolvedValueOnce(null);
    expect((await post({ at: 1, note: "x" })).status).toBe(404);
    expect(m.insertReelShot).not.toHaveBeenCalled();
  });
  it("takes the ids and the place from the second read, the place held to the shots left", async () => {
    const two = three.slice(0, 2);
    m.getReelForRun.mockResolvedValueOnce(found()).mockResolvedValueOnce(found({ shots: two }));
    expect((await post({ at: 3, note: "x" })).status).toBe(202);
    expect(m.insertReelShot).toHaveBeenCalledWith({ orgId: "org-1", reelId: REEL, at: 2, text: written, ids: [U(1), U(2)] });
  });
  it("answers 404 for a reel of another brand or one that is gone", async () => {
    m.getReelForRun.mockResolvedValue(found({ clientId: "client-9" }));
    expect((await post({ at: 0, note: "x" })).status).toBe(404);
    m.getReelForRun.mockResolvedValue(null);
    expect((await post({ at: 0, note: "x" })).status).toBe(404);
  });
  it("refuses when a sketch has no price, or the credits left do not cover it, before writing", async () => {
    m.sketchPrice.mockResolvedValue(null);
    expect((await post({ at: 0, note: "x" })).status).toBe(502);
    m.sketchPrice.mockResolvedValue(12);
    m.availableCredits.mockResolvedValue(5);
    expect((await post({ at: 0, note: "x" })).status).toBe(402);
    expect(m.writeShot).not.toHaveBeenCalled();
  });
  it("fails plainly when the script input cannot be built", async () => {
    m.scriptInput.mockResolvedValue(null);
    const res = await post({ at: 0, note: "x" });
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("Could not add this shot. Try again.");
  });
  it("needs the Generate permission", async () => {
    member("delete");
    expect((await post({ at: 0, note: "x" })).status).toBe(403);
  });
});

describe("PUT /api/clients/[id]/reels/[reelId]/shots", () => {
  it("sets the new order", async () => {
    const res = await put({ order: [U(3), U(1), U(2)] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(m.setReelShots).toHaveBeenCalledWith(REEL, [U(3), U(1), U(2)]);
  });
  it("answers 409 when a shot was added while the order was being set", async () => {
    m.setReelShots.mockRejectedValue(new m.ReelShotsChangedError("x"));
    const res = await put({ order: [U(3), U(1), U(2)] });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(SHOTS_CHANGED);
  });
  it("writes nothing for the order it already has", async () => {
    expect((await put({ order: [U(1), U(2), U(3)] })).status).toBe(200);
    expect(m.setReelShots).not.toHaveBeenCalled();
  });
  it("refuses an order that does not name every shot once", async () => {
    for (const order of [[U(1), U(2)], [U(1), U(2), U(3), U(4)], [U(1), U(1), U(2)], [U(1), U(2), U(4)]]) {
      const res = await put({ order });
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe("The shots have changed. Look again.");
    }
    expect(m.setReelShots).not.toHaveBeenCalled();
  });
  it("refuses an empty or malformed order", async () => {
    expect((await put({ order: [] })).status).toBe(400);
    expect((await put({ order: ["nope"] })).status).toBe(400);
  });
  it("refuses with 409 while a clip is being made, and writes nothing", async () => {
    const making = { id: "gen-1", finish: null, sent: null, steps: [], resolution: null, status: "making" as const, error: null, modelId: "m", shape: "9:16" as const, seconds: 18, videoUrl: null,
      avatar: null, skipped: [], version: null, createdAt: "2026-12-22T00:00:00Z" };
    m.getReelForRun.mockResolvedValue(found({ clips: [making] }));
    const res = await put({ order: [U(3), U(1), U(2)] });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Wait until this board is ready.");
    expect(m.setReelShots).not.toHaveBeenCalled();
  });
  it("answers 404 for a reel of another brand", async () => {
    m.getReelForRun.mockResolvedValue(found({ clientId: "client-9" }));
    expect((await put({ order: [U(1), U(2), U(3)] })).status).toBe(404);
  });
  it("needs the permission that changing work needs", async () => {
    member("delete");
    expect((await put({ order: [U(3), U(1), U(2)] })).status).toBe(403);
  });
});
