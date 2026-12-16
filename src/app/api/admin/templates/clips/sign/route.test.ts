import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({ requireSuperAdmin: vi.fn(), signTemplateClip: vi.fn() }));
vi.mock("@/lib/auth/require-super-admin", () => ({ requireSuperAdmin: m.requireSuperAdmin }));
vi.mock("@/lib/storage", () => ({ signTemplateClip: m.signTemplateClip }));

import { POST } from "./route";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const req = (body: unknown) => new Request("http://x/api/admin/templates/clips/sign", { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  m.requireSuperAdmin.mockResolvedValue({ userId: "admin-1", orgId: "org-1", platformRole: "super_admin" });
  m.signTemplateClip.mockResolvedValue({ signedUrl: "https://put.example", path: "templates/clips/x.mp4", url: "https://storage.example/templates/clips/x.mp4" });
});

describe("POST /api/admin/templates/clips/sign", () => {
  it("is 404 for anyone but a super admin", async () => {
    m.requireSuperAdmin.mockRejectedValue(new Error("NOT_FOUND"));
    await expect(POST(req({ filename: "a.mp4", contentType: "video/mp4", size: 10 }))).rejects.toThrow("NOT_FOUND");
    expect(m.signTemplateClip).not.toHaveBeenCalled();
  });
  it("refuses a file that isn't mp4, mov or webm", async () => {
    const res = await POST(req({ filename: "clip.gif", contentType: "image/gif", size: 10 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Upload a video: mp4, mov or webm.");
    const named = await POST(req({ filename: "clip.mp4", contentType: "image/gif", size: 10 }));
    expect(named.status).toBe(400);
  });
  it("refuses a video over 20 MB, with a sentence", async () => {
    const res = await POST(req({ filename: "a.mp4", contentType: "video/mp4", size: 21 * 1024 * 1024 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("That video is over 20 MB. Upload a shorter or smaller one.");
    expect(m.signTemplateClip).not.toHaveBeenCalled();
  });
  it("refuses an empty file or a body it can't read", async () => {
    expect((await POST(req({ filename: "a.mp4", contentType: "video/mp4", size: 0 }))).status).toBe(400);
    expect((await POST(req({ filename: 7 }))).status).toBe(400);
  });
  it("signs a PUT under the templates folder with a new id", async () => {
    const res = await POST(req({ filename: "Night Routine.MP4", contentType: "video/mp4", size: 5_000_000 }));
    expect(m.signTemplateClip).toHaveBeenCalledWith({ id: expect.stringMatching(UUID), ext: "mp4", contentType: "video/mp4" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ signedUrl: "https://put.example", path: "templates/clips/x.mp4", url: "https://storage.example/templates/clips/x.mp4" });
  });
});
