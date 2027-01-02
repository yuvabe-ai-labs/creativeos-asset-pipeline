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
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG = new Uint8Array([...SIGNATURE, 1, 2, 3]);
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>';
const SVG_LOGO = "https://storage.googleapis.com/b/clients/client-1/logo/a.svg";
const pngOf = (bytes: number) => { const file = new Uint8Array(bytes); file.set(SIGNATURE); return file; };
const CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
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
    expect(res.headers.get("content-security-policy")).toBe(CSP);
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
    hasLogo(SVG_LOGO);
    // Also when storage does not know its type: the type given here is what brings the header.
    for (const type of ["image/svg+xml; charset=utf-8", "application/octet-stream"]) {
      answers(SVG, type);
      const res = await get();
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/svg+xml");
      expect(res.headers.get("content-security-policy")).toBe(CSP);
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    }
  });
  it("a logo kept with no type of its own is served as what its address and its bytes say", async () => {
    answers(PNG, "application/octet-stream");
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    hasLogo("https://storage.googleapis.com/b/clients/client-1/logo/a.JPG");
    answers(new Uint8Array([0xff, 0xd8, 0xff, 1]), "application/octet-stream");
    expect((await get()).headers.get("content-type")).toBe("image/jpeg");
  });
  it("never sends back the type storage keeps: an uploader chose it, and it could make this a web page of the app's own", async () => {
    const page = new Uint8Array([...PNG, ...new TextEncoder().encode("<script>alert(1)</script>")]);
    for (const [address, body, stored, type] of [[LOGO, page, "image/png, text/html", "image/png"], [LOGO, PNG, "text/html", "image/png"], [SVG_LOGO, SVG, "image/foo+xml", "image/svg+xml"]] as const) {
      hasLogo(address);
      answers(body, stored);
      const res = await get();
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe(type);
      expect(res.headers.get("content-security-policy")).toBe(CSP);
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    }
  });
  it("refuses what the finished reel could not draw either, whatever type storage gives it", async () => {
    for (const type of ["application/octet-stream", "image/png"]) {
      answers("<!doctype html><html></html>", type);
      expect((await get()).status).toBe(502);
    }
    hasLogo(SVG_LOGO);
    answers("<svg/>", "image/svg+xml"); // no size of its own
    expect((await get()).status).toBe(502);
    hasLogo("https://storage.googleapis.com/b/clients/client-1/logo/a.gif");
    answers(PNG, "image/gif");
    expect((await get()).status).toBe(502);
    // A name every object has is not a picture type.
    hasLogo("https://storage.googleapis.com/b/clients/client-1/logo/a.constructor");
    answers(PNG, "image/png");
    expect((await get()).status).toBe(502);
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
    answers(pngOf(5 * 1024 * 1024 + 1), "image/png");
    expect((await get()).status).toBe(502);
    answers(pngOf(5 * 1024 * 1024), "image/png");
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
