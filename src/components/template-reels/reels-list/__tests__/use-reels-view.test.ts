import { describe, expect, it } from "vitest";
import type { ReelRow } from "@/lib/reels/schema";
import { groupReels } from "../use-reels-view";

let n = 0;
const row = (over: Partial<ReelRow>): ReelRow => ({
  id: `r${++n}`, batchId: "b1", clientId: "c1", clientName: "Acme", clientSlug: "acme", title: "A reel", productName: "Calm Night Cream",
  conceptName: "Night routine", status: "ready", error: null, credits: 0, startedBy: "Asha", mine: false, createdAt: "2026-12-22T10:00:00Z", clip: null, ...over,
});

describe("groupReels", () => {
  it("puts reels to check or fix under Needs you and reels being made under The app is working, in that order", () => {
    const rows = [row({ id: "w", status: "writing" }), row({ id: "f", status: "failed" }), row({ id: "d", status: "drawing" }), row({ id: "r", status: "ready" })];
    const groups = groupReels(rows, "everyone");
    expect(groups.map((g) => [g.group, g.title, g.rows.map((r) => r.id)])).toEqual([
      ["needs_you", "Needs you", ["f", "r"]],
      ["working", "The app is working", ["w", "d"]],
    ]);
  });
  it("drops a group with nothing in it", () => {
    expect(groupReels([row({ status: "drawing" })], "everyone").map((g) => g.group)).toEqual(["working"]);
    expect(groupReels([], "everyone")).toEqual([]);
  });
  it("keeps the order given (newest first) inside a group", () => {
    const rows = [row({ id: "new", createdAt: "2026-12-22T12:00:00Z" }), row({ id: "old", createdAt: "2026-12-20T12:00:00Z" })];
    expect(groupReels(rows, "everyone")[0].rows.map((r) => r.id)).toEqual(["new", "old"]);
  });
  it("Mine keeps only the reels the person started", () => {
    const rows = [row({ id: "a", mine: true }), row({ id: "b" }), row({ id: "c", mine: true, status: "drawing" })];
    expect(groupReels(rows, "mine").flatMap((g) => g.rows.map((r) => r.id))).toEqual(["a", "c"]);
    expect(groupReels([row({})], "mine")).toEqual([]);
  });
  it("puts a ready clip under Done, a clip being made under The app is working, and a failed clip or a ready board with no clip under Needs you", () => {
    const rows = [row({ id: "done", clip: "ready" }), row({ id: "making", clip: "making" }), row({ id: "failed", clip: "failed" }), row({ id: "board", clip: null })];
    expect(groupReels(rows, "everyone").map((g) => [g.group, g.title, g.rows.map((r) => r.id)])).toEqual([
      ["needs_you", "Needs you", ["failed", "board"]],
      ["working", "The app is working", ["making"]],
      ["done", "Done", ["done"]],
    ]);
  });
});
