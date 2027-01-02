import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { testAccess, testOwnerAccess } from "@/lib/permissions/test-fixtures";
import type { Access } from "@/lib/permissions/model";

vi.mock("server-only", () => ({}));
const { callerMock } = vi.hoisted(() => ({ callerMock: vi.fn() }));
vi.mock("@/lib/dal", () => ({ resolveCallerContext: callerMock, resolveOrgId: vi.fn(async () => "org-1") }));
vi.mock("@/lib/auth/impersonation", () => ({ resolveImpersonationState: vi.fn(async () => ({ isImpersonating: false })) }));
vi.mock("@/lib/db/impersonation-audit", () => ({ logImpersonationEvent: vi.fn(async () => undefined) }));
vi.mock("@/lib/db/clients", () => ({ getClientById: vi.fn(async () => ({ id: "client-1", name: "Acme", org_id: "org-1", logo_url: "https://files/logo.png" })) }));
const as = (access: Access) => callerMock.mockResolvedValue({ userId: "user-1", orgId: "org-1", email: "a@b.c", access });

const m = vi.hoisted(() => ({ getReel: vi.fn(), getFinishHeard: vi.fn(), getClipScript: vi.fn() }));
vi.mock("@/lib/db/reels", () => ({ getReel: m.getReel }));
vi.mock("@/lib/db/reel-finishes", () => ({ getFinishHeard: m.getFinishHeard, getClipScript: m.getClipScript }));

import { GET } from "./route";

const REEL = "00000000-0000-4000-8000-000000000003";
const get = (reelId = REEL) =>
  GET(new NextRequest(`http://localhost/api/clients/client-1/reels/${reelId}/finish/preview`), { params: Promise.resolve({ id: "client-1", reelId }) });
const reel = { clientId: "client-1", endWords: null, finishSettings: { captionStyle: "highlight", transitions: [], endCard: "none", useName: false }, clips: [{ id: "v1", status: "ready", shape: "9:16", seconds: 20, videoUrl: "https://files/clip.mp4" }] };

beforeEach(() => {
  vi.clearAllMocks();
  as(testOwnerAccess());
  m.getReel.mockResolvedValue(reel);
  m.getFinishHeard.mockResolvedValue({ words: [{ text: "try", start: 0, end: 0.3 }, { text: "um", start: 0.4, end: 0.7 }], stressed: [0] });
  m.getClipScript.mockResolvedValue(["Try it"]);
});

describe("GET /api/clients/[id]/reels/[reelId]/finish/preview", () => {
  it("answers what the preview draws: the clip, the words as drawn, the ranking", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ versionId: "v1", clipUrl: "https://files/clip.mp4", words: [{ text: "Try", start: 0, end: 0.3 }], ranked: [0], look: null, transitions: null,
      end: { words: null, brandName: "Acme", logo: expect.stringMatching(/^\/api\/clients\/client-1\/logo\/file\?v=[0-9a-f]{8}$/) } });
    expect(m.getReel).toHaveBeenCalledWith("client-1", REEL);
  });
  it("answers what was found in the clip, so the preview places the captions as the finished reel does (D738)", async () => {
    const look = { cuts: [2.5], frames: [{ t: 0, found: [{ kind: "face", x: 300, y: 1300, w: 480, h: 300 }] }] };
    m.getFinishHeard.mockResolvedValue({ words: [{ text: "try", start: 0, end: 0.3 }], stressed: [0], look });
    expect((await (await get()).json()).look).toEqual(look);
  });
  it("answers the clip's kept transitions, so the preview picks from them as the finished reel does (D739)", async () => {
    const transitions = { cuts: [2.5], shots: 2, ranked: [["flash", "zoom"]], order: [0] };
    m.getFinishHeard.mockResolvedValue({ words: [{ text: "try", start: 0, end: 0.3 }], stressed: [0], look: null, transitions });
    expect((await (await get()).json()).transitions).toEqual(transitions);
  });
  it("never sends the run's token or the words as heard", async () => {
    const text = JSON.stringify(await (await get()).json());
    expect(text).not.toContain("run_token");
    expect(text).not.toContain('"um"');
  });
  it("another brand's reel, or one that is gone, is not found", async () => {
    m.getReel.mockResolvedValue(null);
    expect((await get()).status).toBe(404);
    expect(m.getFinishHeard).not.toHaveBeenCalled();
  });
  it("never sends the logo's own address: the page could not read its pixels", async () => {
    expect(JSON.stringify(await (await get()).json())).not.toContain("https://files/logo.png");
  });
  it("a reel with nothing to preview is not found", async () => {
    m.getFinishHeard.mockResolvedValue(null);
    expect((await get()).status).toBe(404);
  });
  it("refuses an id that is not one", async () => {
    expect((await get("nope")).status).toBe(404);
    expect(m.getReel).not.toHaveBeenCalled();
  });
  it("anyone who may see the brand may see the preview", async () => {
    as(testAccess({ permissions: [], clientIds: ["client-1"] }));
    expect((await get()).status).toBe(200);
  });
  it("says a plain sentence when the read breaks", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.getReel.mockRejectedValue(new Error("connection refused at 10.0.0.4"));
    const res = await get();
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe("Could not load the preview. Try again.");
  });
});
