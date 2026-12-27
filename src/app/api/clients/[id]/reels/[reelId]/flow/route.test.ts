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

const m = vi.hoisted(() => ({ getReelForRun: vi.fn(), saveShotsChanges: vi.fn(), scriptInput: vi.fn(), flowReel: vi.fn() }));
vi.mock("@/lib/db/reels", () => ({ getReelForRun: m.getReelForRun, saveShotsChanges: m.saveShotsChanges }));
vi.mock("@/lib/reels/board/run", () => ({ scriptInput: m.scriptInput }));
vi.mock("@/lib/reels/board/flow", () => ({ flowReel: m.flowReel }));

import { POST } from "./route";

const REEL = U(3);
const post = () => POST(new NextRequest(`http://localhost/api/clients/client-1/reels/${REEL}/flow`, { method: "POST" }),
  { params: Promise.resolve({ id: "client-1", reelId: REEL }) });
const found = (over: Parameters<typeof reel>[0] = {}) => ({ reel: reel({ id: REEL, clientId: "client-1", status: "ready", shots: [1, 2, 3].map((n) => shot(n, { id: U(n) })), ...over }), orgId: "org-1", pictures: ["a"], createdBy: "u0" });
const changes = [{ shotId: U(1), changes: { line: "New one" } }, { shotId: U(3), changes: { line: "New three", begins: "Starts" } }];

beforeEach(() => {
  vi.clearAllMocks();
  as(testOwnerAccess());
  m.getReelForRun.mockResolvedValue(found());
  m.scriptInput.mockResolvedValue({ reel: found().reel, maySay: [], rules: [], details: [] });
  m.flowReel.mockResolvedValue(changes);
  m.saveShotsChanges.mockResolvedValue("saved");
});

describe("POST /api/clients/[id]/reels/[reelId]/flow", () => {
  it("rewrites the lines, saves them together and says which keys changed on which shot", async () => {
    const res = await post();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, changed: { [U(1)]: ["line"], [U(3)]: ["line", "begins"] } });
    expect(m.flowReel.mock.calls[0][1]).toEqual({ recordFor: { orgId: "org-1", clientId: "client-1", userId: "user-1" } });
    expect(m.saveShotsChanges).toHaveBeenCalledWith("client-1", REEL, changes);
  });
  it("with no changes answers an empty map and writes nothing", async () => {
    m.flowReel.mockResolvedValue([]);
    const res = await post();
    expect(await res.json()).toEqual({ ok: true, changed: {} });
    expect(m.saveShotsChanges).not.toHaveBeenCalled();
  });
  it("answers 502 and saves nothing when the writer fails", async () => {
    m.flowReel.mockRejectedValue(new Error("wrong number of entries"));
    const res = await post();
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("Could not rewrite the lines. Try again.");
    expect(m.saveShotsChanges).not.toHaveBeenCalled();
  });
  it("answers 502 when the script input cannot be built", async () => {
    m.scriptInput.mockResolvedValue(null);
    expect((await post()).status).toBe(502);
    expect(m.flowReel).not.toHaveBeenCalled();
  });
  it("refuses with 409 when the board changed under it, and 404 when the reel is gone", async () => {
    m.saveShotsChanges.mockResolvedValue("busy");
    const res = await post();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("This board is still being drawn.");
    m.saveShotsChanges.mockResolvedValue("missing");
    expect((await post()).status).toBe(404);
  });
  it("refuses with 409 when the board is not ready, before asking the model", async () => {
    m.getReelForRun.mockResolvedValue(found({ status: "drawing" }));
    const res = await post();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Wait until this board is ready.");
    expect(m.flowReel).not.toHaveBeenCalled();
  });
  it("answers 404 for a reel of another brand", async () => {
    m.getReelForRun.mockResolvedValue(found({ clientId: "client-9" }));
    expect((await post()).status).toBe(404);
  });
  it("needs the Generate permission", async () => {
    member("delete");
    expect((await post()).status).toBe(403);
  });
});
