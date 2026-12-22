import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { GENERATED, makeAvatar, makeImage } from "@/lib/avatars/__tests__/fixtures";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dal", () => ({ resolveCallerContext: vi.fn(), resolveOrgId: vi.fn() }));
vi.mock("@/lib/auth/impersonation", () => ({ resolveImpersonationState: vi.fn() }));
vi.mock("@/lib/db/impersonation-audit", () => ({ logImpersonationEvent: vi.fn() }));
vi.mock("@/lib/db/clients", () => ({ getClientById: vi.fn() }));
vi.mock("@/lib/db/avatars", () => ({ getAvatar: vi.fn() }));
vi.mock("@/lib/db/generations", () => ({ sumAvatarCredits: vi.fn() }));
vi.mock("@/lib/db/credit-transactions", () => {
  class CreditLimitError extends Error {}
  return { CreditLimitError };
});
vi.mock("@/lib/avatars/generate", () => ({ runAvatarGeneration: vi.fn() }));
vi.mock("@/lib/ai-models/catalog", async () => {
  const { seededModelCatalog } = await import("@/lib/ai-models/test-catalog");
  return { getAiCatalog: async () => seededModelCatalog() };
});
vi.mock("@/lib/image-gen/adapters", async () => {
  const { stubAdapters } = await import("@/lib/ai-models/test-catalog");
  return { imageAdapters: stubAdapters("image", async () => { throw new Error("a route never generates"); }) };
});

import { resolveCallerContext, resolveOrgId } from "@/lib/dal";
import { resolveImpersonationState } from "@/lib/auth/impersonation";
import { getClientById } from "@/lib/db/clients";
import { getAvatar } from "@/lib/db/avatars";
import { sumAvatarCredits } from "@/lib/db/generations";
import { CreditLimitError } from "@/lib/db/credit-transactions";
import { runAvatarGeneration } from "@/lib/avatars/generate";

const NB2 = "gemini:gemini-3.1-flash-image";
const params = Promise.resolve({ id: "c1", avatarId: "a1" });
const post = (body: unknown) =>
  new NextRequest("http://localhost/api/clients/c1/avatars/a1/front-edit", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
const BODY = { modelId: NB2, change: "The saree is royal blue.", batchId: "b1" };
const FRONT_ROW = {
  id: "g-front", status: "succeeded", model_used: NB2,
  inputs_snapshot: { slot: "front", prompt: "p", batchId: "b1", referenceUrls: ["front-url"] },
  output_snapshot: "https://storage.googleapis.com/b/new-front.png",
  meta: { width: 768, height: 1024, sizeBytes: 3 }, created_at: "2026-12-15T10:00:00.000Z",
};
const generatedAvatar = () => makeAvatar({ front: makeImage(GENERATED), personType: "generic" });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(resolveOrgId).mockResolvedValue("org-1");
  vi.mocked(resolveCallerContext).mockResolvedValue({ userId: "user-9", email: "op@x.com", orgId: "org-1" } as never);
  vi.mocked(resolveImpersonationState).mockResolvedValue({ isImpersonating: false } as never);
  vi.mocked(getClientById).mockResolvedValue({ id: "c1", name: "Acme", org_id: "org-1" } as never);
  vi.mocked(getAvatar).mockResolvedValue(generatedAvatar());
  vi.mocked(runAvatarGeneration).mockResolvedValue({ generation: FRONT_ROW as never, creditsCharged: 8 });
  vi.mocked(sumAvatarCredits).mockResolvedValue(48);
});

describe("POST front-edit — the look changed as the direction says (D651)", () => {
  it("makes ONE front candidate from the current front, changed only as asked, and does not pick it", async () => {
    const front = generatedAvatar().front!;
    const { POST } = await import("./route");
    const res = await POST(post(BODY), { params });
    expect(res.status).toBe(201);
    const [args] = vi.mocked(runAvatarGeneration).mock.calls[0];
    expect(args).toMatchObject({ slot: "front", aspect: "3:4", modelId: NB2, referenceUrls: [front.url], batchId: "b1" });
    expect(args.prompt).toContain("Change only this: The saree is royal blue.");
    expect(await res.json()).toMatchObject({
      candidate: { generationId: "g-front", url: FRONT_ROW.output_snapshot }, creditsCharged: 8, spentCredits: 48,
    });
  });

  it("never changes a real person's uploaded photo", async () => {
    vi.mocked(getAvatar).mockResolvedValue(makeAvatar());
    const { POST } = await import("./route");
    const res = await POST(post(BODY), { params });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("real person");
    expect(runAvatarGeneration).not.toHaveBeenCalled();
  });

  it("needs a look first, and a direction", async () => {
    const { POST } = await import("./route");
    expect((await POST(post({ ...BODY, change: "  " }), { params })).status).toBe(400);
    vi.mocked(getAvatar).mockResolvedValue(makeAvatar({ front: null }));
    expect((await POST(post(BODY), { params })).status).toBe(400);
    expect(runAvatarGeneration).not.toHaveBeenCalled();
  });

  it("answers 402 at the credit cap", async () => {
    vi.mocked(runAvatarGeneration).mockRejectedValue(new CreditLimitError("Credit limit reached."));
    const { POST } = await import("./route");
    expect((await POST(post(BODY), { params })).status).toBe(402);
  });
});
