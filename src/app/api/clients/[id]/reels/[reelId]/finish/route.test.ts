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

const m = vi.hoisted(() => ({ startFinishOfNewest: vi.fn() }));
vi.mock("@/lib/reels/finish/start", () => ({ startFinishOfNewest: m.startFinishOfNewest }));

import { CAPTIONS_ALREADY_OFF, CAPTIONS_ALREADY_ON, CLIP_BUSY, FINISH_BUSY, FINISH_DONE, FINISH_NOT_STOPPED, FINISH_STOPPED, FINISH_WIDE } from "@/lib/reels/constants";
import { POST } from "./route";

const REEL = "00000000-0000-4000-8000-000000000003";
const post = (reelId = REEL, body?: unknown) =>
  POST(new NextRequest(`http://localhost/api/clients/client-1/reels/${reelId}/finish`, { method: "POST", ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) }),
    { params: Promise.resolve({ id: "client-1", reelId }) });

beforeEach(() => { vi.clearAllMocks(); as(testOwnerAccess()); m.startFinishOfNewest.mockResolvedValue("started"); });

describe("POST /api/clients/[id]/reels/[reelId]/finish", () => {
  it("starts the finish and answers 202", async () => {
    const res = await post();
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ started: true });
    // No body is Try again: the board that is already deployed sends none.
    expect(m.startFinishOfNewest).toHaveBeenCalledWith({ orgId: "org-1", clientId: "client-1", reelId: REEL }, "retry");
    await post(REEL, {});
    expect(m.startFinishOfNewest).toHaveBeenLastCalledWith(expect.anything(), "retry");
  });
  it.each(["retry", "keep", "captions-off", "captions-on"] as const)("passes on the way out that was pressed: %s", async (action) => {
    expect((await post(REEL, { action })).status).toBe(202);
    expect(m.startFinishOfNewest).toHaveBeenCalledWith({ orgId: "org-1", clientId: "client-1", reelId: REEL }, action);
  });
  it("refuses a way out it does not know, and starts nothing", async () => {
    for (const body of [{ action: "delete" }, { action: 7 }]) expect((await post(REEL, body)).status).toBe(400);
    expect(m.startFinishOfNewest).not.toHaveBeenCalled();
  });
  it.each([
    ["busy", 409, FINISH_BUSY], ["making", 409, CLIP_BUSY], ["wide", 409, FINISH_WIDE], ["done", 409, FINISH_DONE],
    ["stopped", 409, FINISH_STOPPED], ["not-stopped", 409, FINISH_NOT_STOPPED], ["captions-off-already", 409, CAPTIONS_ALREADY_OFF], ["captions-on-already", 409, CAPTIONS_ALREADY_ON],
  ] as const)("answers %s with its sentence", async (result, status, sentence) => {
    m.startFinishOfNewest.mockResolvedValue(result);
    const res = await post();
    expect(res.status).toBe(status);
    expect((await res.json()).error).toBe(sentence);
  });
  it.each(["missing", "no-clip"] as const)("answers %s with 404", async (result) => {
    m.startFinishOfNewest.mockResolvedValue(result);
    expect((await post()).status).toBe(404);
  });
  it("refuses an id that is not one", async () => {
    expect((await post("nope")).status).toBe(404);
    expect(m.startFinishOfNewest).not.toHaveBeenCalled();
  });
  it("refuses someone who may not make things for this brand", async () => {
    as(testAccess({ permissions: [], clientIds: ["client-1"] }));
    expect((await post()).status).toBe(403);
    expect(m.startFinishOfNewest).not.toHaveBeenCalled();
  });
  it("says a plain sentence when starting breaks", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.startFinishOfNewest.mockRejectedValue(new Error("trigger is down"));
    const res = await post();
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("This reel could not be finished. Try again.");
  });
});
