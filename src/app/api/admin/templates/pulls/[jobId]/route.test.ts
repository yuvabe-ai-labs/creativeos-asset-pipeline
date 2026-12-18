import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({ requireSuperAdmin: vi.fn(), getClipPullStatus: vi.fn() }));
vi.mock("@/lib/auth/require-super-admin", () => ({ requireSuperAdmin: m.requireSuperAdmin }));
vi.mock("@/lib/templates/pull/status", () => ({ getClipPullStatus: m.getClipPullStatus }));

import { GET } from "./route";

const J = "11111111-1111-4111-8111-111111111111";
const call = (jobId: string) => GET(new Request(`http://x/api/admin/templates/pulls/${jobId}`), { params: Promise.resolve({ jobId }) });

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.requireSuperAdmin.mockResolvedValue({ userId: "admin-1", orgId: "org-1", platformRole: "super_admin" });
});

describe("GET /api/admin/templates/pulls/[jobId]", () => {
  it("is 404 for anyone but a super admin", async () => {
    m.requireSuperAdmin.mockRejectedValue(new Error("NOT_FOUND"));
    await expect(call(J)).rejects.toThrow("NOT_FOUND");
  });
  it("returns the status", async () => {
    const status = { status: "running", phase: "Getting the video…", error: null, pulled: null };
    m.getClipPullStatus.mockResolvedValue(status);
    const res = await call(J);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(status);
  });
  it("is 404 Not found for a missing job or another kind of job", async () => {
    m.getClipPullStatus.mockResolvedValue(null);
    const res = await call(J);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("Not found");
  });
  it("is 404 for an id that is not a uuid, without looking", async () => {
    const res = await call("not-a-uuid");
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("Not found");
    expect(m.getClipPullStatus).not.toHaveBeenCalled();
  });
});
