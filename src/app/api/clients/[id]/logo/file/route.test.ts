import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { testAccess, testOwnerAccess } from "@/lib/permissions/test-fixtures";
import type { Access } from "@/lib/permissions/model";

vi.mock("server-only", () => ({}));
const { callerMock } = vi.hoisted(() => ({ callerMock: vi.fn() }));
vi.mock("@/lib/dal", () => ({ resolveCallerContext: callerMock, resolveOrgId: vi.fn(async () => "org-1") }));
vi.mock("@/lib/auth/impersonation", () => ({ resolveImpersonationState: vi.fn(async () => ({ isImpersonating: false })) }));
vi.mock("@/lib/db/impersonation-audit", () => ({ logImpersonationEvent: vi.fn(async () => undefined) }));
const { clientMock } = vi.hoisted(() => ({ clientMock: vi.fn() }));
vi.mock("@/lib/db/clients", () => ({ getClientById: clientMock }));
const as = (access: Access) => callerMock.mockResolvedValue({ userId: "user-1", orgId: "org-1", email: "a@b.c", access });

import { GET } from "./route";

const LOGO = "https://storage.googleapis.com/b/clients/client-1/logo/a.png";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const fetchMock = vi.fn();
const get = (query = "") => GET(new NextRequest(`http://localhost/api/clients/client-1/logo/file${query}`), { params: Promise.resolve({ id: "client-1" }) });
const answers = (body: BodyInit | null, type: string, init: ResponseInit = {}) => fetchMock.mockResolvedValue(new Response(body, { ...init, headers: { "content-type": type, ...init.headers } }));
const hasLogo = (logo_url: string | null) => clientMock.mockResolvedValue({ id: "client-1", name: "Acme", org_id: "org-1", logo_url });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  as(testOwnerAccess());
  hasLogo(LOGO);
});

describe("GET /api/clients/[id]/logo/file", () => {
  it("answers the logo's own bytes and type from this origin, never a redirect", async () => {
    answers(PNG, "image/png");
    const res = await get("?v=abcd1234");
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("private, max-age=300");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toBeNull();
  });
  it("fetches only the stored address, whatever the request says, and follows it nowhere else", async () => {
    answers(PNG, "image/png");
    await get("?url=http://169.254.169.254/&v=http://evil.test/x.png");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(LOGO, expect.objectContaining({ redirect: "error" }));
  });
  it("a brand with no logo is not found, and nothing is fetched", async () => {
    hasLogo(null);
    expect((await get()).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("an SVG opened directly can run nothing", async () => {
    answers("<svg/>", "image/svg+xml; charset=utf-8");
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; style-src 'unsafe-inline'");
  });
  it("refuses an answer that is not an image, one that failed, and one that never came", async () => {
    answers("<html/>", "text/html");
    expect((await get()).status).toBe(502);
    answers("gone", "image/png", { status: 404 });
    expect((await get()).status).toBe(502);
    fetchMock.mockRejectedValue(new Error("connect 10.0.0.4"));
    const res = await get();
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain("10.0.0.4");
  });
  it("refuses a file over 5 MB, by what it says and by what it holds", async () => {
    answers(PNG, "image/png", { headers: { "content-length": String(5 * 1024 * 1024 + 1) } });
    expect((await get()).status).toBe(502);
    answers(new Uint8Array(5 * 1024 * 1024 + 1), "image/png");
    expect((await get()).status).toBe(502);
    answers(new Uint8Array(5 * 1024 * 1024), "image/png");
    expect((await get()).status).toBe(200);
  });
  it("anyone who may see the brand may see its logo; anyone else may not", async () => {
    answers(PNG, "image/png");
    as(testAccess({ permissions: [], clientIds: ["client-1"] }));
    expect((await get()).status).toBe(200);
    as(testAccess({ permissions: [], clientIds: ["client-2"] }));
    expect((await get()).status).toBe(404);
  });
});
