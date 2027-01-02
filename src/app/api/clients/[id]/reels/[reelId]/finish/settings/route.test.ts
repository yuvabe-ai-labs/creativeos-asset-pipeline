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

const m = vi.hoisted(() => ({ setReelFinishSettings: vi.fn() }));
vi.mock("@/lib/db/reels", () => ({ setReelFinishSettings: m.setReelFinishSettings }));

import { PUT } from "./route";
import { DEFAULT_TRANSITIONS } from "@/lib/reels/constants";

const REEL = "00000000-0000-4000-8000-000000000003";
const put = (body: unknown, reelId = REEL) =>
  PUT(new NextRequest(`http://localhost/api/clients/client-1/reels/${reelId}/finish/settings`, { method: "PUT", body: typeof body === "string" ? body : JSON.stringify(body) }),
    { params: Promise.resolve({ id: "client-1", reelId }) });

beforeEach(() => { vi.clearAllMocks(); as(testOwnerAccess()); m.setReelFinishSettings.mockImplementation(async (_c: string, _r: string, settings: unknown) => settings); });

describe("PUT /api/clients/[id]/reels/[reelId]/finish/settings", () => {
  it("saves a known style and the tiles on this brand's reel, and answers with what is kept", async () => {
    const res = await put({ captionStyle: "slam", transitions: ["whip", "flash"] });
    expect(res.status).toBe(200);
    // Each tile once, in the tiles' order.
    expect(await res.json()).toEqual({ settings: { captionStyle: "slam", transitions: ["flash", "whip"] } });
    expect(m.setReelFinishSettings).toHaveBeenCalledWith("client-1", REEL, { captionStyle: "slam", transitions: ["flash", "whip"] });
  });
  it("saves the end card's look and the skipped logo when they are sent (D742)", async () => {
    const res = await put({ captionStyle: "slam", transitions: [], endCard: "full", useName: true });
    expect(res.status).toBe(200);
    expect(m.setReelFinishSettings).toHaveBeenCalledWith("client-1", REEL, { captionStyle: "slam", transitions: [], endCard: "full", useName: true });
  });
  it("a page opened before end cards sends neither: they are not passed on at all, so the stored ones stay", async () => {
    await put({ captionStyle: "slam", transitions: [] });
    // Key by key: an undefined laid over the stored setting would reset it.
    expect(Object.keys(m.setReelFinishSettings.mock.calls[0][2])).toEqual(["captionStyle", "transitions"]);
    await put({ captionStyle: "slam", transitions: [], useName: true });
    expect(Object.keys(m.setReelFinishSettings.mock.calls[1][2]).sort()).toEqual(["captionStyle", "transitions", "useName"]);
  });
  it("refuses an end card it does not know", async () => {
    for (const over of [{ endCard: "banana" }, { endCard: null }, { useName: "yes" }]) expect((await put({ captionStyle: "slam", transitions: [], ...over })).status).toBe(400);
    expect(m.setReelFinishSettings).not.toHaveBeenCalled();
  });
  it("saves None too, and every tile off", async () => {
    expect((await put({ captionStyle: "none", transitions: DEFAULT_TRANSITIONS })).status).toBe(200);
    expect((await put({ captionStyle: "slam", transitions: [] })).status).toBe(200);
    expect(m.setReelFinishSettings).toHaveBeenLastCalledWith("client-1", REEL, { captionStyle: "slam", transitions: [] });
  });
  it("refuses a style or a transition it does not know, a body with either left out, and a body that is not one, and saves nothing", async () => {
    for (const body of [{ captionStyle: "slam" }, { transitions: DEFAULT_TRANSITIONS }, { captionStyle: "slam", transitions: ["wipe"] }, { captionStyle: "slam", transitions: "flash" },
      { captionStyle: "slam", transitions: ["flash", "leak", "zoom", "whip", "dip", "flash"] }, { captionStyle: "wavy", transitions: [] }, {}, { captionStyle: 3, transitions: [] }, "not json"]) {
      const res = await put(body);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("Unknown setting");
    }
    expect(m.setReelFinishSettings).not.toHaveBeenCalled();
  });
  it("a reel of another brand, or one that is gone, is not found", async () => {
    m.setReelFinishSettings.mockResolvedValue(null);
    expect((await put({ captionStyle: "slam", transitions: [] })).status).toBe(404);
  });
  it("refuses an id that is not one", async () => {
    expect((await put({ captionStyle: "slam", transitions: [] }, "nope")).status).toBe(404);
    expect(m.setReelFinishSettings).not.toHaveBeenCalled();
  });
  it("refuses someone who may not make things for this brand", async () => {
    as(testAccess({ permissions: [], clientIds: ["client-1"] }));
    expect((await put({ captionStyle: "slam", transitions: [] })).status).toBe(403);
    expect(m.setReelFinishSettings).not.toHaveBeenCalled();
  });
  it("says a plain sentence when the save breaks, never the raw reason", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.setReelFinishSettings.mockRejectedValue(new Error("connection refused at 10.0.0.4"));
    const res = await put({ captionStyle: "slam", transitions: [] });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("Could not save the setting. Try again.");
  });
});
