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

const send = (path = "clients/client-1/logo/a.png") =>
  POST(new NextRequest("http://localhost/api/clients/client-1/logo/finalize", { method: "POST", body: JSON.stringify({ path, filename: "a.png" }) }),
    { params: Promise.resolve({ id: "client-1" }) });

beforeEach(() => {
  Object.values(m).forEach((mock) => mock.mockReset());
  callerMock.mockResolvedValue({ userId: "user-1", orgId: "org-1", email: "a@b.c", access: testOwnerAccess() });
  m.finishWaitingReels.mockResolvedValue(0);
  m.uploadClientLogo.mockResolvedValue({ url: "https://files/clients/client-1/logo/a.png" });
});

describe("POST /api/clients/[id]/logo/finalize", () => {
  it("keeps the logo, then finishes the brand's waiting reels (D742)", async () => {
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
  it.each([
    ["a step up", "clients/client-1/logo/../../client-2/logo/a.png"],
    ["a step up that stays in the folder", "clients/client-1/logo/x/../a.png"],
    ["a step up at the end", "clients/client-1/logo/.."],
    ["a backslash", "clients/client-1/logo/..\\..\\a.png"],
    ["a backslash alone", "clients/client-1/logo/x\\a.png"],
    ["a leading slash", "/clients/client-1/logo/a.png"],
    // An address is read with these as "..", too.
    ["a step up written in code", "clients/client-1/logo/%2e%2E/%2e./client-2/logo/a.png"],
    ["a step up with a tab in it", "clients/client-1/logo/.\t./.\t./client-2/logo/a.png"],
  ])("refuses a path with %s, and saves nothing", async (_what, path) => {
    const res = await send(path);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Upload path does not belong to this client." });
    expect(m.updateClientLogoUrl).not.toHaveBeenCalled();
    expect(m.finishWaitingReels).not.toHaveBeenCalled();
  });
  it("takes a file name with dots and spaces in it", async () => {
    expect((await send("clients/client-1/logo/1-my..logo v1.2.png")).status).toBe(200);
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
