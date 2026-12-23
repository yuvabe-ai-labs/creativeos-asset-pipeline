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
const member = (...permissions: Array<"generate" | "delete">) => as(testAccess({ permissions, clientIds: ["client-1"] }));
const U = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

const m = vi.hoisted(() => ({ startClip: vi.fn() }));
vi.mock("@/lib/reels/clip/start", async () => ({
  startClip: m.startClip,
  ClipRefused: (await vi.importActual<typeof import("@/lib/reels/clip/refused")>("@/lib/reels/clip/refused")).ClipRefused,
}));

import { SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { ClipRefused } from "@/lib/reels/clip/refused";
import { CLIP_BUSY } from "@/lib/reels/constants";
import { POST } from "./route";

const REEL = U(3);
const good = { modelId: SEEDANCE_MODEL_ID, shape: "9:16", avatar: { kind: "avatar", avatarId: U(7) }, skipped: ["https://x/p2.jpg"] };
const post = (b: unknown = good, reelId = REEL) =>
  POST(new NextRequest(`http://localhost/api/clients/client-1/reels/${reelId}/clip`, { method: "POST", body: JSON.stringify(b) }), { params: Promise.resolve({ id: "client-1", reelId }) });

beforeEach(() => {
  vi.clearAllMocks();
  as(testOwnerAccess());
  m.startClip.mockResolvedValue({ clipId: "gen-1" });
});

describe("POST /api/clients/[id]/reels/[reelId]/clip", () => {
  it("starts the clip and answers 202 with its id", async () => {
    const res = await post();
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ clipId: "gen-1" });
    expect(m.startClip).toHaveBeenCalledWith({
      orgId: "org-1", clientId: "client-1", reelId: REEL, userId: "user-1", userEmail: "a@b.c", body: good, mock: false,
    });
  });
  it("passes mock only when it is exactly true", async () => {
    await post({ ...good, mock: true });
    expect(m.startClip.mock.calls[0][0].mock).toBe(true);
    expect(m.startClip.mock.calls[0][0].body).toEqual(good);
  });
  it("answers 404 for an id that is not one, and for a reel startClip can't find", async () => {
    expect((await post(good, "nope")).status).toBe(404);
    expect(m.startClip).not.toHaveBeenCalled();
    m.startClip.mockRejectedValue(new ClipRefused("Not found", 404));
    expect((await post()).status).toBe(404);
  });
  it("answers 400 for an unknown model, shape or a long list of skipped pictures", async () => {
    expect((await post({ ...good, modelId: "veo:veo-3" })).status).toBe(400);
    expect((await post({ ...good, shape: "1:1" })).status).toBe(400);
    expect((await post({ ...good, skipped: Array.from({ length: 13 }, (_, i) => `https://x/${i}.jpg`) })).status).toBe(400);
    expect((await post({ ...good, skipped: ["not a url"] })).status).toBe(400);
    expect((await post({ ...good, avatar: { kind: "picture" } })).status).toBe(400);
    expect(m.startClip).not.toHaveBeenCalled();
    expect((await post({ ...good, avatar: null })).status).toBe(202);
  });
  it("answers a refusal with its own words and status", async () => {
    m.startClip.mockRejectedValue(new ClipRefused(CLIP_BUSY, 409));
    const res = await post();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(CLIP_BUSY);
  });
  it("refuses a member without Generate", async () => {
    member("delete");
    expect((await post()).status).toBe(403);
    expect(m.startClip).not.toHaveBeenCalled();
    member("generate");
    expect((await post()).status).toBe(202);
  });
});
