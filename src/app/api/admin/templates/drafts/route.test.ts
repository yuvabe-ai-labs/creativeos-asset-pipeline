import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({ requireSuperAdmin: vi.fn(), isTemplateClipUrl: vi.fn(), startConceptDraft: vi.fn() }));
vi.mock("@/lib/auth/require-super-admin", () => ({ requireSuperAdmin: m.requireSuperAdmin }));
vi.mock("@/lib/storage", () => ({ isTemplateClipUrl: m.isTemplateClipUrl }));
vi.mock("@/lib/templates/draft/start", () => ({ startConceptDraft: m.startConceptDraft, COULD_NOT_START: "Couldn't start reading the video. Try again." }));

import { POST } from "./route";

const C = "11111111-1111-4111-8111-111111111111";
const CLIP = "https://storage.example/templates/clips/2b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b.mp4";
const req = (body: unknown) => new Request("http://x/api/admin/templates/drafts", { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.requireSuperAdmin.mockResolvedValue({ userId: "admin-1", orgId: "org-1", platformRole: "super_admin" });
  m.isTemplateClipUrl.mockReturnValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/admin/templates/drafts", () => {
  it("is 404 for anyone but a super admin", async () => {
    m.requireSuperAdmin.mockRejectedValue(new Error("NOT_FOUND"));
    await expect(POST(req({ categoryId: C, clipUrl: CLIP }))).rejects.toThrow("NOT_FOUND");
    expect(m.startConceptDraft).not.toHaveBeenCalled();
  });
  it("refuses a video that isn't one of ours", async () => {
    m.isTemplateClipUrl.mockReturnValue(false);
    expect((await POST(req({ categoryId: C, clipUrl: "https://elsewhere.example/x.mp4" }))).status).toBe(400);
    expect(m.startConceptDraft).not.toHaveBeenCalled();
  });
  it("refuses a body without a category", async () => {
    expect((await POST(req({ clipUrl: CLIP }))).status).toBe(400);
  });
  it("starts the reading for the admin's own org and answers 202 with the job id", async () => {
    m.startConceptDraft.mockResolvedValue({ jobId: "j1" });
    const res = await POST(req({ categoryId: C, clipUrl: CLIP }));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ jobId: "j1" });
    expect(m.startConceptDraft).toHaveBeenCalledWith({ categoryId: C, clipUrl: CLIP, orgId: "org-1", userId: "admin-1", source: null });
  });
  it("passes the video's source along when it is a real pin link", async () => {
    m.startConceptDraft.mockResolvedValue({ jobId: "j1" });
    const source = { url: "https://www.pinterest.com/pin/123/", by: "someone", title: "A reel", description: "" };
    expect((await POST(req({ categoryId: C, clipUrl: CLIP, source }))).status).toBe(202);
    expect(m.startConceptDraft).toHaveBeenCalledWith({ categoryId: C, clipUrl: CLIP, orgId: "org-1", userId: "admin-1", source });
  });
  it("passes the video's source along when it is a real Instagram reel link", async () => {
    m.startConceptDraft.mockResolvedValue({ jobId: "j1" });
    const source = { url: "https://www.instagram.com/reel/DZF-BbBxWJl/", by: "some.brand", title: "", description: "Night routine" };
    expect((await POST(req({ categoryId: C, clipUrl: CLIP, source }))).status).toBe(202);
    expect(m.startConceptDraft).toHaveBeenCalledWith({ categoryId: C, clipUrl: CLIP, orgId: "org-1", userId: "admin-1", source });
  });
  it("refuses a source that is not a pin or reel link", async () => {
    const source = { url: "https://elsewhere.example/pin/123/", by: "", title: "", description: "" };
    const res = await POST(req({ categoryId: C, clipUrl: CLIP, source }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Add the video again.");
    expect(m.startConceptDraft).not.toHaveBeenCalled();
  });
  it("answers 502 with a sentence when the task can't be started", async () => {
    m.startConceptDraft.mockRejectedValue(new Error("anything"));
    const res = await POST(req({ categoryId: C, clipUrl: CLIP }));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("Couldn't start reading the video. Try again.");
  });
});
