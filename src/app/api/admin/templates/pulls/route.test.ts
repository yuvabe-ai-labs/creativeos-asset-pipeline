import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({ requireSuperAdmin: vi.fn(), startClipPull: vi.fn() }));
vi.mock("@/lib/auth/require-super-admin", () => ({ requireSuperAdmin: m.requireSuperAdmin }));
vi.mock("@/lib/storage", () => ({ isTemplateClipUrl: (url: string) => url.startsWith("https://storage.example/templates/clips/") }));
vi.mock("@/lib/templates/pull/start", () => ({ startClipPull: m.startClipPull, COULD_NOT_START_PULL: "Couldn't start getting the video. Try again." }));

import { POST } from "./route";

const STORED = "https://storage.example/templates/clips/2b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b.mp4";
const req = (body: unknown) => new Request("http://x/api/admin/templates/pulls", { method: "POST", body: JSON.stringify(body) });
const who = { orgId: "org-1", userId: "admin-1" };

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.requireSuperAdmin.mockResolvedValue({ userId: "admin-1", orgId: "org-1", platformRole: "super_admin" });
  m.startClipPull.mockResolvedValue({ jobId: "j1" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/admin/templates/pulls", () => {
  it("starts a pull for a pin link", async () => {
    const res = await POST(req({ pinUrl: "https://in.pinterest.com/pin/1/" }));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ jobId: "j1" });
    expect(m.startClipPull).toHaveBeenCalledWith({ input: { pinUrl: "https://in.pinterest.com/pin/1/" }, ...who });
  });
  it("starts a pull for an Instagram reel link, kept as the post's own address", async () => {
    const res = await POST(req({ instagramUrl: "https://instagram.com/some.brand/reel/DZF-BbBxWJl/?igsh=abc" }));
    expect(res.status).toBe(202);
    expect(m.startClipPull).toHaveBeenCalledWith({ input: { instagramUrl: "https://www.instagram.com/reel/DZF-BbBxWJl/" }, ...who });
  });
  it("starts a pull for an uploaded video of this app's", async () => {
    expect((await POST(req({ clipUrl: STORED }))).status).toBe(202);
    expect(m.startClipPull).toHaveBeenCalledWith({ input: { clipUrl: STORED }, ...who });
  });
  it("refuses anything else before a job exists", async () => {
    const error = async (body: unknown) => {
      const res = await POST(req(body));
      expect(res.status).toBe(400);
      return (await res.json()).error;
    };
    expect(await error({ pinUrl: "https://example.com" })).toBe("Paste a link to a Pinterest pin or an Instagram reel.");
    expect(await error({ pinUrl: "https://169.254.169.254/pin/1/" })).toBe("Paste a link to a Pinterest pin or an Instagram reel.");
    expect(await error({ instagramUrl: "https://www.instagram.com/some.brand/" })).toBe("Paste a link to a Pinterest pin or an Instagram reel.");
    expect(await error({ instagramUrl: "https://in.pinterest.com/pin/1/" })).toBe("Paste a link to a Pinterest pin or an Instagram reel.");
    expect(await error({ pinUrl: "https://www.instagram.com/reel/abc/" })).toBe("Paste a link to a Pinterest pin or an Instagram reel.");
    expect(await error({ clipUrl: "https://x/a.mp4" })).toBe("Upload the video again.");
    expect(await error({})).toBe("Paste a link to a Pinterest pin or an Instagram reel.");
    expect(await error({ pinUrl: "https://in.pinterest.com/pin/1/", clipUrl: STORED })).toBe("Paste a link to a Pinterest pin or an Instagram reel.");
    expect(await error("not an object")).toBe("Paste a link to a Pinterest pin or an Instagram reel.");
    expect(m.startClipPull).not.toHaveBeenCalled();
  });
  it("is for super admins only", async () => {
    m.requireSuperAdmin.mockRejectedValue(new Error("NOT_FOUND"));
    await expect(POST(req({ pinUrl: "https://in.pinterest.com/pin/1/" }))).rejects.toThrow("NOT_FOUND");
    expect(m.startClipPull).not.toHaveBeenCalled();
  });
  it("answers 502 with a sentence when the task can't be started", async () => {
    m.startClipPull.mockRejectedValue(new Error("anything"));
    const res = await POST(req({ clipUrl: STORED }));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("Couldn't start getting the video. Try again.");
  });
});
