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

const m = vi.hoisted(() => ({ startReelIdeas: vi.fn() }));
vi.mock("@/lib/reels/ideas/start", () => ({ startReelIdeas: m.startReelIdeas }));

import { POST } from "./route";

const params = Promise.resolve({ id: "client-1" });
const body = (over: Record<string, unknown> = {}) => ({ productId: U(1), conceptId: U(2), stories: ["My sister before her wedding"], keep: [{ jobId: U(4), ideaId: U(5) }], ...over });
const post = (b: unknown) => POST(new NextRequest("http://localhost/api/clients/client-1/reels/ideas", { method: "POST", body: JSON.stringify(b) }), { params });

beforeEach(() => {
  vi.clearAllMocks();
  as(testOwnerAccess());
  m.startReelIdeas.mockResolvedValue({ jobId: U(9) });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/clients/[id]/reels/ideas", () => {
  it("starts the writing for the brand and answers 202 with the job", async () => {
    const res = await post(body());
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ jobId: U(9) });
    expect(m.startReelIdeas).toHaveBeenCalledWith({ orgId: "org-1", clientId: "client-1", userId: "user-1", input: body() });
  });
  it("starts with no stories and nothing kept", async () => {
    expect((await post({ productId: U(1), conceptId: U(2) })).status).toBe(202);
    expect(m.startReelIdeas.mock.calls[0][0].input).toMatchObject({ stories: [], keep: [] });
  });
  it("refuses more than 5 stories, a story over 300 characters, more than 3 kept, and ids that are not ids", async () => {
    for (const bad of [{ stories: Array(6).fill("s") }, { stories: ["x".repeat(301)] }, { keep: Array(4).fill({ jobId: U(4), ideaId: "a" }) }, { conceptId: "k" }]) {
      expect((await post(body(bad))).status).toBe(400);
    }
    expect(m.startReelIdeas).not.toHaveBeenCalled();
  });
  it("answers 502 with a sentence when the writing can't be started", async () => {
    m.startReelIdeas.mockRejectedValue(new Error("Could not write ideas. Try again."));
    const res = await post(body());
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("Could not write ideas. Try again.");
  });
  it("needs the Generate permission", async () => {
    member("delete");
    expect((await post(body())).status).toBe(403);
  });
});
