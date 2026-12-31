import { describe, expect, it } from "vitest";
import { GET } from "./route";

// The fonts the finish page draws in, served to the board's preview (D734).
const get = (query = "") => GET(new Request(`http://localhost/reel-finish/font${query}`));

describe("GET /reel-finish/font", () => {
  it("serves Gilroy, kept by the browser for a long time", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("font/ttf");
    expect(res.headers.get("Cache-Control")).toContain("max-age=31536000");
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(10_000);
  });
  it("serves Clash Display when asked", async () => {
    const res = await get("?family=clash");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("font/woff2");
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(5_000);
  });
  it("serves no other file, whatever is asked", async () => {
    const res = await get("?family=../../.env");
    expect(res.headers.get("Content-Type")).toBe("font/ttf");
  });
});
