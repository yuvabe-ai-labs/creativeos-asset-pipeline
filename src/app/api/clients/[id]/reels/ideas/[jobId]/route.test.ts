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

const m = vi.hoisted(() => ({ getReelIdeasStatus: vi.fn() }));
vi.mock("@/lib/reels/ideas/status", () => ({ getReelIdeasStatus: m.getReelIdeasStatus }));

import { GET } from "./route";

const get = (jobId: string) => GET(new NextRequest(`http://localhost/api/clients/client-1/reels/ideas/${jobId}`), { params: Promise.resolve({ id: "client-1", jobId }) });

beforeEach(() => { vi.clearAllMocks(); member(); });

describe("GET /api/clients/[id]/reels/ideas/[jobId]", () => {
  it("gives where the writing stands", async () => {
    const status = { status: "running", phase: "Writing ideas…", error: null, ideas: [] };
    m.getReelIdeasStatus.mockResolvedValue(status);
    expect(await (await get(U(9))).json()).toEqual(status);
    expect(m.getReelIdeasStatus).toHaveBeenCalledWith(U(9), "client-1");
  });
  it("answers 404 for another brand's job, and for an id that is not one without asking", async () => {
    m.getReelIdeasStatus.mockResolvedValue(null);
    expect((await get(U(9))).status).toBe(404);
    m.getReelIdeasStatus.mockClear();
    expect((await get("nope")).status).toBe(404);
    expect(m.getReelIdeasStatus).not.toHaveBeenCalled();
  });
});
