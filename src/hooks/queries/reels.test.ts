import { describe, it, expect } from "vitest";
import { reel, shot } from "@/lib/reels/__tests__/fixtures";
import { reelsPollMs, REELS_POLL_MS, withShotText } from "./reels";

describe("reelsPollMs", () => {
  it("looks again only while a reel is being written or drawn", () => {
    expect(reelsPollMs(undefined)).toBe(false);
    expect(reelsPollMs([reel({ status: "ready" }), reel({ status: "failed" })])).toBe(false);
    expect(reelsPollMs([reel({ status: "ready" }), reel({ status: "drawing" })])).toBe(REELS_POLL_MS);
    expect(reelsPollMs([reel({ status: "writing" })])).toBe(REELS_POLL_MS);
  });
});

describe("withShotText", () => {
  const a = reel({ id: "a", shots: [shot(1), shot(2)] });
  const b = reel({ id: "b", shots: [shot(1)] });

  it("changes one word of one shot of one reel, and nothing else", () => {
    const next = withShotText([a, b], { reelId: "a", shotId: "shot-2", key: "line", value: "New line" });
    expect(next[0].shots[1].text.line).toBe("New line");
    expect(next[0].shots[0]).toBe(a.shots[0]);
    expect(next[1]).toBe(b);
    expect(a.shots[1].text.line).toBe("Line 2");
  });
  it("gives the same page back when nothing changes or the shot is not there", () => {
    const page = [a, b];
    expect(withShotText(page, { reelId: "a", shotId: "shot-2", key: "line", value: "Line 2" })).toBe(page);
    expect(withShotText(page, { reelId: "b", shotId: "shot-2", key: "line", value: "x" })).toBe(page);
    expect(withShotText(page, { reelId: "z", shotId: "shot-1", key: "seconds", value: 4 })).toBe(page);
  });
});
