import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({ requireSuperAdmin: vi.fn() }));
vi.mock("@/lib/auth/require-super-admin", () => ({ requireSuperAdmin: m.requireSuperAdmin }));
vi.mock("@/lib/storage", () => ({ publicUrlFor: (path: string) => `https://storage.example/${path}` }));

import { POST } from "./route";

const ID = "2b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b";
const req = (body: unknown) => new Request("http://x/api/admin/templates/clips", { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  m.requireSuperAdmin.mockResolvedValue({ userId: "admin-1", orgId: "org-1", platformRole: "super_admin" });
});

describe("POST /api/admin/templates/clips (finalize)", () => {
  it("is 404 for anyone but a super admin", async () => {
    m.requireSuperAdmin.mockRejectedValue(new Error("NOT_FOUND"));
    await expect(POST(req({ path: `templates/clips/${ID}.mp4` }))).rejects.toThrow("NOT_FOUND");
  });
  it("refuses a path outside the templates folder or with a second folder in it", async () => {
    for (const path of ["clients/c1/x.mp4", `templates/clips/../${ID}.mp4`, `templates/clips/a/${ID}.mp4`, `templates/clips/${ID}.gif`]) {
      expect((await POST(req({ path }))).status, path).toBe(400);
    }
    expect((await POST(req({}))).status).toBe(400);
  });
  it("returns the public URL it builds from the path", async () => {
    const path = `templates/clips/${ID}.mp4`;
    expect(await (await POST(req({ path }))).json()).toEqual({ clipUrl: `https://storage.example/${path}` });
  });
});
