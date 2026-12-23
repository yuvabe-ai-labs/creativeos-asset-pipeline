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

const m = vi.hoisted(() => ({ listBatch: vi.fn() }));
vi.mock("@/lib/db/reels", () => ({ listBatch: m.listBatch }));

import { GET } from "./route";

const get = (batchId: string) => GET(new NextRequest(`http://localhost/api/clients/client-1/reels/batches/${batchId}`), { params: Promise.resolve({ id: "client-1", batchId }) });

beforeEach(() => { vi.clearAllMocks(); member(); });

describe("GET /api/clients/[id]/reels/batches/[batchId]", () => {
  it("gives the reels started together", async () => {
    m.listBatch.mockResolvedValue([{ id: "r1" }]);
    expect(await (await get(U(8))).json()).toEqual({ reels: [{ id: "r1" }] });
    expect(m.listBatch).toHaveBeenCalledWith("client-1", U(8));
  });
  it("answers 404 for a page with no reels of this brand, and for an id that is not one", async () => {
    m.listBatch.mockResolvedValue([]);
    expect((await get(U(8))).status).toBe(404);
    expect((await get("nope")).status).toBe(404);
    expect(m.listBatch).toHaveBeenCalledTimes(1);
  });
});
