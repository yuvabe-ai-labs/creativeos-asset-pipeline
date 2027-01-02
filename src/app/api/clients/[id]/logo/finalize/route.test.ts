import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { testOwnerAccess } from "@/lib/permissions/test-fixtures";

vi.mock("server-only", () => ({}));
const { callerMock } = vi.hoisted(() => ({ callerMock: vi.fn() }));
vi.mock("@/lib/dal", () => ({ resolveCallerContext: callerMock, resolveOrgId: vi.fn(async () => "org-1") }));
vi.mock("@/lib/auth/impersonation", () => ({ resolveImpersonationState: vi.fn(async () => ({ isImpersonating: false })) }));
vi.mock("@/lib/db/impersonation-audit", () => ({ logImpersonationEvent: vi.fn(async () => undefined) }));
const m = vi.hoisted(() => ({ updateClientLogoUrl: vi.fn(), finishWaitingReels: vi.fn(), uploadClientLogo: vi.fn() }));
vi.mock("@/lib/db/clients", () => ({ getClientById: vi.fn(async () => ({ id: "client-1", name: "Acme", org_id: "org-1" })), updateClientLogoUrl: m.updateClientLogoUrl }));
vi.mock("@/lib/reels/finish/waiting", () => ({ finishWaitingReels: m.finishWaitingReels }));
vi.mock("@/lib/storage/gcs", () => ({ publicUrlFor: (path: string) => `https://files/${path}` }));

import { POST } from "./route";

const send = () =>
  POST(new NextRequest("http://localhost/api/clients/client-1/logo/finalize", { method: "POST", body: JSON.stringify({ path: "clients/client-1/logo/a.png", filename: "a.png" }) }),
    { params: Promise.resolve({ id: "client-1" }) });

beforeEach(() => {
  Object.values(m).forEach((mock) => mock.mockReset());
  callerMock.mockResolvedValue({ userId: "user-1", orgId: "org-1", email: "a@b.c", access: testOwnerAccess() });
  m.finishWaitingReels.mockResolvedValue(0);
  m.uploadClientLogo.mockResolvedValue({ url: "https://files/clients/client-1/logo/a.png" });
});

describe("POST /api/clients/[id]/logo/finalize", () => {
  it("keeps the logo, then finishes the brand's waiting reels (D740)", async () => {
    const order: string[] = [];
    m.updateClientLogoUrl.mockImplementation(async () => { order.push("logo"); });
    m.finishWaitingReels.mockImplementation(async () => { order.push("reels"); return 2; });
    const res = await send();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ logoUrl: "https://files/clients/client-1/logo/a.png" });
    expect(order).toEqual(["logo", "reels"]);
    expect(m.updateClientLogoUrl).toHaveBeenCalledWith("client-1", "https://files/clients/client-1/logo/a.png");
    expect(m.finishWaitingReels).toHaveBeenCalledWith({ orgId: "org-1", clientId: "client-1" });
  });
  it("the logo is saved even when the reels cannot be started", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.finishWaitingReels.mockRejectedValue(new Error("trigger is down"));
    expect((await send()).status).toBe(200);
  });
  it("a logo that could not be saved starts nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.updateClientLogoUrl.mockRejectedValue(new Error("down"));
    await send().catch(() => undefined);
    expect(m.finishWaitingReels).not.toHaveBeenCalled();
  });
});
