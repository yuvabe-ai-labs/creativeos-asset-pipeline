import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("server-only", () => ({}));
const mockFrom = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: () => ({ from: mockFrom }) }));
import { listCanvasPictureNames } from "./media-cards";

beforeEach(() => mockFrom.mockReset());

describe("listCanvasPictureNames (D620)", () => {
  it("reads the canvas's picture URLs, then their cards: two queries for the whole canvas", async () => {
    const calls: Array<{ table: string; select?: string; in?: [string, unknown] }> = [];
    mockFrom.mockImplementation((table: string) => {
      const call: (typeof calls)[number] = { table };
      calls.push(call);
      const q: any = {
        select: (cols: string) => { call.select = cols; return q; },
        eq: () => q,
        in: (col: string, v: unknown) => {
          call.in = [col, v];
          if (table === "nodes") {
            return Promise.resolve({ data: [
              { type: "file", file_url: "https://x/f.png", active: null },
              { type: "composite", file_url: null, active: { output: "https://x/c.png" } },
              { type: "image-gen", file_url: null, active: [{ output: { not: "a url" } }] },
            ], error: null });
          }
          return Promise.resolve({ data: [{ url: "https://x/c.png", kind: "scene", name: "Kitchen walk", about: "x" }], error: null });
        },
      };
      return q;
    });
    expect(await listCanvasPictureNames("cv1")).toEqual({ "https://x/c.png": { kind: "scene", name: "Kitchen walk" } });
    expect(calls.map((c) => c.table)).toEqual(["nodes", "media_cards"]);
    expect(calls[0].in).toEqual(["type", ["file", "draw", "image-gen", "composite"]]);
    // Only the URL fields of each node, never its whole data.
    expect(calls[0].select).toContain("data->>fileUrl");
    expect(calls[0].select).not.toMatch(/(^|,\s*)data(,|$)/);
    expect(calls[1].in).toEqual(["url", ["https://x/f.png", "https://x/c.png"]]);
  });
});
