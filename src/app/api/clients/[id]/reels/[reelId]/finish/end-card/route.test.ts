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

const m = vi.hoisted(() => ({ setReelEndWords: vi.fn() }));
vi.mock("@/lib/db/reels", () => ({ setReelEndWords: m.setReelEndWords }));

import { PUT } from "./route";

const REEL = "00000000-0000-4000-8000-000000000003";
const WORDS = { line: "Sleep on it", button: "Shop now", where: "Nykaa" };
const put = (body: unknown, reelId = REEL) =>
  PUT(new NextRequest(`http://localhost/api/clients/client-1/reels/${reelId}/finish/end-card`, { method: "PUT", body: typeof body === "string" ? body : JSON.stringify(body) }),
    { params: Promise.resolve({ id: "client-1", reelId }) });

beforeEach(() => { vi.clearAllMocks(); as(testOwnerAccess()); m.setReelEndWords.mockImplementation(async (_c: string, _r: string, words: unknown) => words); });

describe("PUT /api/clients/[id]/reels/[reelId]/finish/end-card", () => {
  it("saves the words cleaned, and answers with what is kept", async () => {
    const res = await put({ line: "  Sleep\n on  it ", button: "Shop now", where: "Nykaa" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ words: WORDS });
    expect(m.setReelEndWords).toHaveBeenCalledWith("client-1", REEL, WORDS);
  });
  it("saves an empty word, and words exactly at their limits", async () => {
    expect((await put({ line: "", button: "", where: "" })).status).toBe(200);
    expect((await put({ line: "a".repeat(40), button: "b".repeat(24), where: "c".repeat(32) })).status).toBe(200);
  });
  it("refuses a word past its limit, a word left out, and a body that is not one, and saves nothing", async () => {
    for (const body of [{ ...WORDS, line: "a".repeat(41) }, { ...WORDS, button: "b".repeat(25) }, { ...WORDS, where: "c".repeat(33) }, { line: "x" }, { ...WORDS, line: 3 }, "not json"]) {
      expect((await put(body)).status).toBe(400);
    }
    expect(m.setReelEndWords).not.toHaveBeenCalled();
  });
  it("a reel of another brand, or one that is gone, is not found", async () => {
    m.setReelEndWords.mockResolvedValue(null);
    expect((await put(WORDS)).status).toBe(404);
  });
  it("refuses an id that is not one", async () => {
    expect((await put(WORDS, "nope")).status).toBe(404);
    expect(m.setReelEndWords).not.toHaveBeenCalled();
  });
  it("refuses someone who may only look", async () => {
    as(testAccess({ permissions: [], clientIds: ["client-1"] }));
    expect((await put(WORDS)).status).toBe(403);
    expect(m.setReelEndWords).not.toHaveBeenCalled();
  });
  it("says a plain sentence when the save breaks, never the raw reason", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.setReelEndWords.mockRejectedValue(new Error("connection refused at 10.0.0.4"));
    const res = await put(WORDS);
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("Could not save the end card's words. Try again.");
  });
});
