import { describe, expect, it } from "vitest";
import { REEL_STOPPED, SKETCH_TIMED_OUT } from "../constants";
import { toReel, toReelRow, toReelShot } from "../rows";

const NOW = Date.parse("2026-12-22T10:30:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const shotRow = (over: Record<string, unknown> = {}) => ({
  id: "s1", reel_id: "r1", position: 0, details: { label: "HOOK", happens: "She opens the jar", seconds: 4 },
  sketch_status: "none", sketch_url: null, sketch_error: null, sketch_started_at: null, ...over,
});
const reelRow = (over: Record<string, unknown> = {}) => ({
  id: "r1", client_id: "c1", batch_id: "b1", product_id: "p1", product_name: "Calm Night Cream", concept_name: "Night routine",
  on_screen: "person", sound: "voice", status: "ready", error: null, created_by: "u1", created_at: ago(60), updated_at: ago(60),
  idea: { title: "Before bed", place: "Bathroom", story: null, angle: [{ key: "who", name: "Who", value: "Working woman" }, { nope: 1 }] },
  ...over,
});

describe("reel rows", () => {
  it("reads a sketch drawing for 11 minutes as failed, with why", () => {
    const s = toReelShot(shotRow({ sketch_status: "drawing", sketch_started_at: ago(11) }), NOW);
    expect(s.sketch).toEqual({ status: "failed", url: null, error: SKETCH_TIMED_OUT });
    expect(toReelShot(shotRow({ sketch_status: "drawing", sketch_started_at: ago(2) }), NOW).sketch.status).toBe("drawing");
  });
  it("reads loose shot words: a missing text is empty and missing seconds are 0", () => {
    const s = toReelShot(shotRow({ details: { label: "NOPE", happens: 7 } }), NOW);
    expect(s.text).toEqual({ label: "BODY", job: "", begins: "", camera: "", light: "", happens: "", framing: "", movement: "",
      product: "", seconds: 0, sound: "", line: "", speaker: "" });
  });
  it("builds a reel from its row, its shots in order and what it was charged", () => {
    const r = toReel(reelRow(), [shotRow({ id: "s2", position: 1 }), shotRow()], 36, NOW);
    expect(r).toMatchObject({ id: "r1", clientId: "c1", batchId: "b1", productId: "p1", title: "Before bed", place: "Bathroom",
      story: null, status: "ready", credits: 36, angle: [{ key: "who", name: "Who", value: "Working woman" }] });
    expect(r.shots.map((s) => s.id)).toEqual(["s1", "s2"]);
  });
  it("keeps the product's picture addresses and the clips it is given", () => {
    const r = toReel(reelRow({ pictures: [{ url: "https://x/p1.jpg" }, { nope: 1 }] }), [], 0, NOW);
    expect(r).toMatchObject({ pictureCount: 2, pictures: ["https://x/p1.jpg"], clips: [] });
  });
  it("reads a reel drawing with no change for 16 minutes as failed, with why", () => {
    expect(toReel(reelRow({ status: "drawing", updated_at: ago(16) }), [], 0, NOW)).toMatchObject({ status: "failed", error: REEL_STOPPED });
    expect(toReel(reelRow({ status: "drawing", updated_at: ago(3) }), [], 0, NOW)).toMatchObject({ status: "drawing", error: null });
  });
  it("keeps the end card's words, null until they are written, and the brand it is given (D742)", () => {
    const words = { line: "Sleep on it", button: "Shop now", where: "Nykaa" };
    const r = toReel(reelRow({ end_card: words }), [], 0, NOW, [], null, null, { name: "DermDoc", hasLogo: false });
    expect(r.endWords).toEqual(words);
    expect(r.brand).toEqual({ name: "DermDoc", hasLogo: false });
    expect(toReel(reelRow({ end_card: null }), [], 0, NOW).endWords).toBeNull();
  });
  it("a line of the list says its reel waits for a logo", () => {
    const extra = { clientName: "DermDoc", clientSlug: "dermdoc", startedBy: "Priya", mine: true, credits: 12, clip: "ready" as const, finish: "done" as const };
    expect(toReelRow(reelRow(), { ...extra, waits: true }, NOW).waits).toBe(true);
  });
  it("builds a line of the Reels list", () => {
    const row = toReelRow(reelRow({ status: "writing", updated_at: ago(16) }),
      { clientName: "DermDoc", clientSlug: "dermdoc", startedBy: "Priya", mine: true, credits: 12, clip: "ready" }, NOW);
    expect(row).toEqual({ id: "r1", batchId: "b1", clientId: "c1", clientName: "DermDoc", clientSlug: "dermdoc", title: "Before bed",
      productName: "Calm Night Cream", conceptName: "Night routine", status: "failed", error: REEL_STOPPED, credits: 12,
      startedBy: "Priya", mine: true, createdAt: reelRow().created_at, clip: "ready", finish: null, waits: false });
  });
});
