import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({ requireSuperAdmin: vi.fn(), getConceptDraftStatus: vi.fn() }));
vi.mock("@/lib/auth/require-super-admin", () => ({ requireSuperAdmin: m.requireSuperAdmin }));
vi.mock("@/lib/templates/draft/status", () => ({ getConceptDraftStatus: m.getConceptDraftStatus }));

import { GET } from "./route";

const call = (jobId: string) => GET(new Request(`http://x/api/admin/templates/drafts/${jobId}`), { params: Promise.resolve({ jobId }) });

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.requireSuperAdmin.mockResolvedValue({ userId: "admin-1", orgId: "org-1", platformRole: "super_admin" });
});

describe("GET /api/admin/templates/drafts/[jobId]", () => {
  it("is 404 for anyone but a super admin", async () => {
    m.requireSuperAdmin.mockRejectedValue(new Error("NOT_FOUND"));
    await expect(call("j1")).rejects.toThrow("NOT_FOUND");
  });
  it("is 404 for a job of another kind", async () => {
    m.getConceptDraftStatus.mockResolvedValue(null);
    expect((await call("j1")).status).toBe(404);
  });
  it("returns the status, the line and the draft", async () => {
    const status = { status: "running", phase: "Watching the video…", error: null, draft: null };
    m.getConceptDraftStatus.mockResolvedValue(status);
    const res = await call("j1");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(status);
  });
});
