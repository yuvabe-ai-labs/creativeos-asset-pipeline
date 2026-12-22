import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { fetchPublic, isPublicAddress, NotPublicError } from "../public-fetch";

const PUBLIC = async () => ["93.184.216.34"];
const body = (text: string, type = "image/jpeg") => new Response(text, { status: 200, headers: { "content-type": type } });
const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });
const opts = (over: Partial<Parameters<typeof fetchPublic>[1]> = {}) => ({ lookup: PUBLIC, maxBytes: 1000, timeoutMs: 1000, ...over });

describe("isPublicAddress", () => {
  it.each(["127.0.0.1", "10.0.0.5", "169.254.169.254", "192.168.1.1", "172.20.0.1", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "::ffff:7f00:1", "not-an-ip"])(
    "%s is not public", (ip) => expect(isPublicAddress(ip)).toBe(false));
  it.each(["8.8.8.8", "151.101.1.1", "172.32.0.1", "100.128.0.1", "2606:4700::1111", "::ffff:8.8.8.8"])(
    "%s is public", (ip) => expect(isPublicAddress(ip)).toBe(true));
});

describe("fetchPublic", () => {
  it.each(["http://shop.example/a.jpg", "ftp://shop.example/a.jpg", "file:///etc/passwd", "not a url"])("refuses %s without asking for it", async (href) => {
    const fetchImpl = vi.fn();
    await expect(fetchPublic(href, opts({ fetchImpl }))).rejects.toBeInstanceOf(NotPublicError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("refuses an address written as a private number, and a host with one private address among public ones", async () => {
    const fetchImpl = vi.fn();
    await expect(fetchPublic("https://10.0.0.5/a.jpg", opts({ fetchImpl }))).rejects.toBeInstanceOf(NotPublicError);
    await expect(fetchPublic("https://[::1]/a.jpg", opts({ fetchImpl }))).rejects.toBeInstanceOf(NotPublicError);
    await expect(fetchPublic("https://cdn.example/a.jpg", opts({ fetchImpl, lookup: async () => ["8.8.8.8", "10.0.0.1"] }))).rejects.toBeInstanceOf(NotPublicError);
    await expect(fetchPublic("https://cdn.example/a.jpg", opts({ fetchImpl, lookup: async () => [] }))).rejects.toBeInstanceOf(NotPublicError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("returns the bytes, the type and the final address", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => body("JPEG"));
    const got = await fetchPublic("https://cdn.example/a.jpg", opts({ fetchImpl, headers: { "User-Agent": "x" } }));
    expect(got.bytes.toString()).toBe("JPEG");
    expect(got.contentType).toBe("image/jpeg");
    expect(got.url).toBe("https://cdn.example/a.jpg");
    expect(fetchImpl.mock.calls[0][1]).toMatchObject({ redirect: "manual", headers: { "User-Agent": "x" } });
  });
  it("checks a redirect's address before following it", async () => {
    const fetchImpl = vi.fn(async () => redirect("https://inner.example/secret"));
    const lookup = vi.fn(async (host: string) => (host === "inner.example" ? ["10.0.0.1"] : ["8.8.8.8"]));
    await expect(fetchPublic("https://cdn.example/a.jpg", opts({ fetchImpl, lookup }))).rejects.toBeInstanceOf(NotPublicError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it("follows a relative redirect, and stops after three", async () => {
    const once = vi.fn().mockResolvedValueOnce(redirect("/b.jpg")).mockResolvedValueOnce(body("B"));
    expect((await fetchPublic("https://cdn.example/a.jpg", opts({ fetchImpl: once }))).url).toBe("https://cdn.example/b.jpg");
    const loop = vi.fn(async () => redirect("https://cdn.example/again"));
    await expect(fetchPublic("https://cdn.example/a.jpg", opts({ fetchImpl: loop }))).rejects.toThrow();
    expect(loop).toHaveBeenCalledTimes(4);
  });
  it("refuses a body over the limit and an answer that is not ok", async () => {
    await expect(fetchPublic("https://cdn.example/a.jpg", opts({ fetchImpl: vi.fn(async () => body("x".repeat(2000))) }))).rejects.toThrow();
    await expect(fetchPublic("https://cdn.example/a.jpg", opts({ fetchImpl: vi.fn(async () => new Response("no", { status: 403 })) }))).rejects.toThrow();
  });
});
