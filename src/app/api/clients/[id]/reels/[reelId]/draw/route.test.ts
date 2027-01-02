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

const m = vi.hoisted(() => {
  class ReelBusyError extends Error {}
  return { ReelBusyError, getReelForRun: vi.fn(), startDraw: vi.fn(), sketchPrice: vi.fn(), availableCredits: vi.fn(),
    changeShot: vi.fn(), scriptInput: vi.fn(), saveShotChanges: vi.fn() };
});
vi.mock("@/lib/db/reels", () => ({ getReelForRun: m.getReelForRun, saveShotChanges: m.saveShotChanges }));
vi.mock("@/lib/reels/board/change", () => ({ changeShot: m.changeShot }));
vi.mock("@/lib/reels/board/run", () => ({ scriptInput: m.scriptInput }));
vi.mock("@/lib/reels/board/start", () => ({ startDraw: m.startDraw, ReelBusyError: m.ReelBusyError }));
vi.mock("@/lib/reels/board/price", () => ({ sketchPrice: m.sketchPrice }));
vi.mock("@/lib/billing/available", () => ({ availableCredits: m.availableCredits }));

import { POST } from "./route";

const REEL = U(3);
const post = (b: unknown = {}) => POST(new NextRequest(`http://localhost/api/clients/client-1/reels/${REEL}/draw`, { method: "POST", body: JSON.stringify(b) }), { params: Promise.resolve({ id: "client-1", reelId: REEL }) });
const sketched = (ready: number) => [1, 2, 3, 4, 5, 6].map((n) => shot(n, { id: U(n), sketch: { status: n <= ready ? "ready" : "failed", url: null, error: null } }));
const found = (over: Parameters<typeof reel>[0] = {}) => ({ reel: reel({ id: REEL, clientId: "client-1", status: "failed", shots: sketched(4), ...over }), orgId: "org-1", pictures: ["a", "b"], createdBy: "u0" });

beforeEach(() => {
  vi.clearAllMocks();
  as(testOwnerAccess());
  m.getReelForRun.mockResolvedValue(found());
  m.sketchPrice.mockResolvedValue(12);
  m.availableCredits.mockResolvedValue(1000);
  m.startDraw.mockResolvedValue(undefined);
  m.scriptInput.mockResolvedValue({ reel: found().reel, maySay: [], rules: [], details: [] });
  m.changeShot.mockResolvedValue({ changes: { happens: "She pumps it into her palm" } });
  m.saveShotChanges.mockResolvedValue("saved");
});

describe("POST /api/clients/[id]/reels/[reelId]/draw", () => {
  it("with a note: rewrites that shot's words, saves what changed, then redraws it", async () => {
    const res = await post({ shotId: U(2), note: "  Pump into the palm  " });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ ok: true, changed: ["happens"] });
    expect(m.changeShot.mock.calls[0][0].id).toBe(U(2));
    expect(m.changeShot.mock.calls[0][1]).toBe("Pump into the palm");
    expect(m.changeShot.mock.calls[0][3]).toEqual({ recordFor: { orgId: "org-1", clientId: "client-1", userId: "user-1" } });
    expect(m.saveShotChanges).toHaveBeenCalledWith("client-1", REEL, U(2), { happens: "She pumps it into her palm" });
    expect(m.startDraw.mock.calls[0][0].shotIds).toEqual([U(2)]);
    // D750: the redraw is told which words the note changed, so it is drawn after the sketch it replaces.
    expect(m.startDraw.mock.calls[0][0].noted).toEqual({ shotId: U(2), changed: ["happens"] });
    expect(m.saveShotChanges.mock.invocationCallOrder[0]).toBeLessThan(m.startDraw.mock.invocationCallOrder[0]);
  });
  it("a note that can't be followed changes nothing, draws nothing and says why", async () => {
    m.changeShot.mockResolvedValue({ refused: "That would claim a result the product may not claim." });
    const res = await post({ shotId: U(2), note: "Say it clears acne" });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toBe("That would claim a result the product may not claim.");
    expect(m.saveShotChanges).not.toHaveBeenCalled();
    expect(m.startDraw).not.toHaveBeenCalled();
  });
  it("an empty note is a plain redraw; a note needs one shot, and is never longer than 400 characters", async () => {
    expect((await post({ shotId: U(2), note: "   " })).status).toBe(202);
    expect(m.changeShot).not.toHaveBeenCalled();
    expect((await post({ note: "Softer light" })).status).toBe(400);
    expect((await post({ shotId: U(2), note: "x".repeat(401) })).status).toBe(400);
    expect(m.startDraw).toHaveBeenCalledTimes(1);
  });
  it("with a note, nothing is rewritten when the credits don't cover the sketch", async () => {
    m.availableCredits.mockResolvedValue(5);
    expect((await post({ shotId: U(2), note: "Pump into the palm" })).status).toBe(402);
    expect(m.changeShot).not.toHaveBeenCalled();
  });
  it("with a note on a reel whose script is not written, refuses before asking the model", async () => {
    m.getReelForRun.mockResolvedValue(found({ shots: sketched(4).map((x) => ({ ...x, text: { ...x.text, seconds: 0 } })) }));
    const res = await post({ shotId: U(2), note: "Pump into the palm" });
    expect(res.status).toBe(409);
    expect(m.changeShot).not.toHaveBeenCalled();
  });
  it("a note whose rewrite changes no word still redraws", async () => {
    m.changeShot.mockResolvedValue({ changes: {} });
    const res = await post({ shotId: U(2), note: "Make the hand look natural" });
    expect(await res.json()).toEqual({ ok: true, changed: [] });
    expect(m.saveShotChanges).not.toHaveBeenCalled();
    expect(m.startDraw).toHaveBeenCalledTimes(1);
  });
  it("redraws the whole board", async () => {
    const res = await post();
    expect(res.status).toBe(202);
    expect(m.startDraw).toHaveBeenCalledWith({ clientId: "client-1", reelId: REEL, userId: "user-1", shotIds: "all" });
    expect(m.sketchPrice).toHaveBeenCalledWith(2);
  });
  it("redraws one shot, and only the shots without a sketch for Try again", async () => {
    await post({ shotId: U(2) });
    expect(m.startDraw.mock.calls[0][0].shotIds).toEqual([U(2)]);
    await post({ only: "missing" });
    expect(m.startDraw.mock.calls[1][0].shotIds).toBe("missing");
  });
  it("refuses with 409 while the board is still being drawn, before and at the start", async () => {
    m.getReelForRun.mockResolvedValue(found({ status: "drawing" }));
    const res = await post();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("This board is still being drawn.");
    expect(m.startDraw).not.toHaveBeenCalled();
    m.getReelForRun.mockResolvedValue(found());
    m.startDraw.mockRejectedValue(new m.ReelBusyError("This board is still being drawn."));
    expect((await post()).status).toBe(409);
  });
  it("refuses with 409 CLIP_BUSY while a clip of the reel is being made, before anything is changed or drawn", async () => {
    const making = { id: "gen-1", finish: null, sent: null, steps: [], resolution: null, status: "making" as const, error: null, modelId: "m", shape: "9:16" as const, seconds: 18, videoUrl: null,
      avatar: null, skipped: [], version: null, createdAt: "2026-12-22T00:00:00Z" };
    m.getReelForRun.mockResolvedValue(found({ clips: [making] }));
    const res = await post({ shotId: U(2), note: "Pump into the palm" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("This reel's clip is still being made.");
    expect(m.changeShot).not.toHaveBeenCalled();
    expect(m.startDraw).not.toHaveBeenCalled();
  });
  it("refuses with 402 when the credits do not cover what is asked for, counting only the shots it would draw", async () => {
    m.availableCredits.mockResolvedValue(24);
    expect((await post({ only: "missing" })).status).toBe(202);
    expect((await post({ shotId: U(1) })).status).toBe(202);
    const res = await post();
    expect(res.status).toBe(402);
    expect(m.startDraw).toHaveBeenCalledTimes(2);
  });
  it("answers 404 for a reel of another brand, a reel that is gone, and a shot that is not this reel's", async () => {
    m.getReelForRun.mockResolvedValue(found({ clientId: "client-9" }));
    expect((await post()).status).toBe(404);
    m.getReelForRun.mockResolvedValue(null);
    expect((await post()).status).toBe(404);
    m.getReelForRun.mockResolvedValue(found());
    expect((await post({ shotId: U(9) })).status).toBe(404);
    expect(m.startDraw).not.toHaveBeenCalled();
  });
  it("refuses when a sketch has no price", async () => {
    m.sketchPrice.mockResolvedValue(null);
    expect((await post()).status).toBe(502);
    expect(m.startDraw).not.toHaveBeenCalled();
  });
  it("needs the Generate permission", async () => {
    member("delete");
    expect((await post()).status).toBe(403);
  });
});
