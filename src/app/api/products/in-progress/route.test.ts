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

const m = vi.hoisted(() => ({ listProductsInProgress: vi.fn() }));
vi.mock("@/lib/db/products-progress", () => ({ listProductsInProgress: m.listProductsInProgress }));

import { GET } from "./route";

const get = () => GET(new NextRequest("http://localhost/api/products/in-progress"));

beforeEach(() => { vi.clearAllMocks(); m.listProductsInProgress.mockResolvedValue([{ id: "p1" }]); });

describe("GET /api/products/in-progress", () => {
  it("lists only the brands the caller is on", async () => {
    as(testAccess({ permissions: ["generate"], clientIds: ["client-2", "client-1"] }));
    expect(await (await get()).json()).toEqual({ products: [{ id: "p1" }] });
    expect(m.listProductsInProgress).toHaveBeenCalledWith({ clientIds: ["client-1", "client-2"], orgId: "org-1" });
  });
  it("lists every brand's for the owner", async () => {
    as(testOwnerAccess());
    await get();
    expect(m.listProductsInProgress).toHaveBeenCalledWith({ clientIds: null, orgId: "org-1" });
  });
  it("never returns the raw reason of a failure", async () => {
    as(testOwnerAccess());
    m.listProductsInProgress.mockRejectedValue(new Error("relation background_jobs exploded"));
    const res = await get();
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("exploded");
  });
});
