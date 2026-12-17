import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dal", () => ({
  resolveCallerContext: vi.fn(async () => ({ userId: "user-1", platformRole: "member", orgId: "org-1", mustChangePassword: false })),
  resolveOrgId: vi.fn(async () => "org-1"),
}));
vi.mock("@/lib/auth/impersonation", () => ({ resolveImpersonationState: vi.fn(async () => ({ isImpersonating: false })) }));
vi.mock("@/lib/db/impersonation-audit", () => ({ logImpersonationEvent: vi.fn(async () => undefined) }));
vi.mock("@/lib/db/clients", () => ({ getClientById: vi.fn(async () => ({ id: "client-1", name: "Acme", org_id: "org-1" })) }));

vi.mock("@/lib/storage", () => ({ publicUrlFor: (p: string) => `https://storage.example/${p}` }));

import { POST } from "./route";

const ID = "2b1b1b1b-1b1b-4b1b-8b1b-1b1b1b1b1b1b";
const params = Promise.resolve({ id: "client-1" });
const call = (body: unknown) =>
  POST(new NextRequest("http://localhost/api/clients/client-1/products/pictures", { method: "POST", body: JSON.stringify(body) }), { params });

beforeEach(() => vi.clearAllMocks());

describe("POST /api/clients/[id]/products/pictures", () => {
  it("finalises a path under this brand's products", async () => {
    const res = await call({ path: `clients/client-1/products/${ID}.png` });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: `https://storage.example/clients/client-1/products/${ID}.png` });
  });
  it("finalises only a path under this brand's products", async () => {
    for (const path of [`clients/client-2/products/${ID}.jpg`, `templates/clips/${ID}.mp4`, `clients/client-1/products/../../x.jpg`]) {
      const res = await call({ path });
      expect(res.status, path).toBe(400);
      expect((await res.json()).error).toBe("Upload the picture again.");
    }
    expect((await call({})).status).toBe(400);
  });
});
