import { describe, expect, it, vi, beforeEach } from "vitest";
import { product, reel, shot, skin } from "../../__tests__/fixtures";
import type { Reel, ReelShot, SketchStatus } from "../../schema";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({
  getReelForRun: vi.fn(), setReelStatus: vi.fn(), saveScript: vi.fn(), getClientProduct: vi.fn(), getTemplateCategoryOnly: vi.fn(), takeReel: vi.fn(),
}));
vi.mock("@/lib/db/reels", () => ({ getReelForRun: m.getReelForRun, setReelStatus: m.setReelStatus, saveScript: m.saveScript, takeReel: m.takeReel }));
vi.mock("@/lib/db/products", () => ({ getClientProduct: m.getClientProduct }));
vi.mock("@/lib/db/templates", () => ({ getTemplateCategoryOnly: m.getTemplateCategoryOnly }));
vi.mock("@/lib/ai-models/catalog", () => ({ getAiCatalog: async () => ({}) }));
vi.mock("@/lib/ai-models/model-lists", () => ({ imageModelsFrom: () => ({}) }));
vi.mock("@/lib/scripts/visualise/panel-inputs", () => ({ panelReferenceCap: () => 5 }));
vi.mock("@/lib/db/credit-transactions", () => ({ CreditLimitError: class CreditLimitError extends Error {} }));
vi.mock("../script", () => ({ writeScript: vi.fn() }));
vi.mock("../draw", () => ({ drawSketch: vi.fn() }));

import { CreditLimitError } from "@/lib/db/credit-transactions";
import { runReelBoard } from "../run";

// The reel as the database holds it: drawing a shot changes it, as the real draw does.
let stored: Reel;
const sketch = (id: string, status: SketchStatus) => {
  stored = { ...stored, shots: stored.shots.map((s) => (s.id === id ? { ...s, sketch: { status, url: status === "ready" ? "u" : null, error: null } } : s)) };
};
const unwritten = (n: number) => shot(n, {}, { seconds: 0, sound: "", line: "", speaker: "" });
const draws = (outcome: (s: ReelShot) => SketchStatus | Error = () => "ready") =>
  vi.fn(async ({ shot: s }: { shot: ReelShot; userId: string | null }) => {
    const out = outcome(s);
    if (out instanceof Error) { sketch(s.id, "failed"); throw out; }
    sketch(s.id, out);
  });
const write = () => vi.fn(async (...given: [Reel, unknown, unknown]) => given[0].shots.map((s) => ({ ...s.text, seconds: 3, sound: "Room", line: "Hi", speaker: "Her" })));
const payload = (shotIds: string[] | "missing" | "all" = "all") => ({ reelId: "r1", clientId: product.clientId, userId: "u9", shotIds, token: "tok-1" });
const statuses = () => m.setReelStatus.mock.calls.map((c) => c.slice(1));

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  stored = reel({ status: "writing", shots: [1, 2, 3, 4, 5, 6].map(unwritten) });
  m.getReelForRun.mockImplementation(async () => ({ reel: stored, orgId: "o1", pictures: ["https://x/p1.jpg"], createdBy: "u1" }));
  m.takeReel.mockResolvedValue(true);
  m.getClientProduct.mockResolvedValue(product);
  m.getTemplateCategoryOnly.mockResolvedValue(skin);
  m.saveScript.mockImplementation(async (_id: string, shots: Reel["shots"][number]["text"][]) => {
    stored = { ...stored, shots: stored.shots.map((s, i) => ({ ...s, text: shots[i] })) };
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("runReelBoard", () => {
  it("writes the script once, then draws every shot, and ends ready", async () => {
    const [w, d] = [write(), draws()];
    await runReelBoard(payload(), { write: w, draw: d });
    expect(w).toHaveBeenCalledTimes(1);
    expect(w.mock.calls[0][1]).toMatchObject({ maySay: ["Dermatologist tested"], rules: skin.rules });
    expect(w.mock.calls[0][2]).toEqual({ recordFor: { orgId: "o1", clientId: product.clientId, userId: "u9" } });
    expect(m.saveScript).toHaveBeenCalledTimes(1);
    expect(d).toHaveBeenCalledTimes(6);
    expect(d.mock.calls[0][0]).toMatchObject({ orgId: "o1", userId: "u9", pictures: ["https://x/p1.jpg"], cap: 5 });
    expect(d.mock.calls[0][0].shot.text.seconds).toBe(3);
    expect(statuses()).toEqual([["writing"], ["drawing"], ["ready"]]);
  });
  it("does not write the script again when the shots already have seconds", async () => {
    stored = reel({ status: "drawing" });
    const [w, d] = [write(), draws()];
    await runReelBoard(payload(), { write: w, draw: d });
    expect(w).not.toHaveBeenCalled();
    expect(m.getClientProduct).not.toHaveBeenCalled();
    expect(statuses()).toEqual([["drawing"], ["ready"]]);
  });
  it("draws only the shots without a sketch for 'missing'", async () => {
    stored = reel({ status: "drawing", shots: [1, 2, 3, 4, 5, 6].map((n) => shot(n, { sketch: { status: n <= 4 ? "ready" : n === 5 ? "failed" : "none", url: n <= 4 ? "u" : null, error: null } })) });
    const d = draws();
    await runReelBoard(payload("missing"), { write: write(), draw: d });
    expect(d.mock.calls.map((c) => c[0].shot.id)).toEqual(["shot-5", "shot-6"]);
    expect(statuses().at(-1)).toEqual(["ready"]);
  });
  it("draws only the shot asked for, and never one of another reel", async () => {
    stored = reel({ status: "drawing", shots: [1, 2, 3].map((n) => shot(n, { sketch: { status: "ready", url: "u", error: null } })) });
    const d = draws();
    await runReelBoard(payload(["shot-2", "someone-elses-shot"]), { write: write(), draw: d });
    expect(d.mock.calls.map((c) => c[0].shot.id)).toEqual(["shot-2"]);
  });
  it("a redraw from a note draws that shot after the sketch it replaces, and no other (D750)", async () => {
    stored = reel({ status: "drawing", shots: [1, 2].map((n) => shot(n, { sketch: { status: "ready", url: `https://s/old-${n}.png`, error: null } })) });
    const d = draws();
    await runReelBoard({ ...payload(["shot-1", "shot-2"]), noted: { shotId: "shot-2", changed: ["movement"] } }, { write: write(), draw: d });
    const given = (id: string) => (d.mock.calls.find((c) => c[0].shot.id === id)![0] as { earlier?: unknown }).earlier;
    expect(given("shot-2")).toEqual({ url: "https://s/old-2.png", changed: ["movement"] });
    expect(given("shot-1")).toBeUndefined();
  });
  it("a noted shot with no sketch yet is drawn from its words alone", async () => {
    stored = reel({ status: "drawing", shots: [shot(1, { sketch: { status: "failed", url: null, error: "x" } })] });
    const d = draws();
    await runReelBoard({ ...payload(["shot-1"]), noted: { shotId: "shot-1", changed: ["movement"] } }, { write: write(), draw: d });
    expect((d.mock.calls[0][0] as { earlier?: unknown }).earlier).toBeUndefined();
  });
  it("stops starting shots once credits run out, ends failed with the credit message", async () => {
    stored = reel({ status: "drawing", shots: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => shot(n)) });
    const d = draws((s) => (s.position >= 1 ? new CreditLimitError("Your agency has used its credits.") : "ready"));
    await runReelBoard(payload(), { write: write(), draw: d });
    expect(d.mock.calls.length).toBeLessThan(9);
    expect(statuses().at(-1)).toEqual(["failed", "Your agency has used its credits."]);
  });
  it("ends failed with 'Some sketches could not be drawn.' when one shot failed", async () => {
    stored = reel({ status: "drawing" });
    const d = draws((s) => (s.id === "shot-3" ? "failed" : "ready"));
    await runReelBoard(payload(), { write: write(), draw: d });
    expect(d).toHaveBeenCalledTimes(6);
    expect(statuses().at(-1)).toEqual(["failed", "Some sketches could not be drawn."]);
  });
  it("ends failed with 'Could not write this reel. Try again.' when the script throws, and draws nothing", async () => {
    const d = draws();
    await runReelBoard(payload(), { write: vi.fn().mockRejectedValue(new Error("boom")), draw: d });
    expect(d).not.toHaveBeenCalled();
    expect(statuses()).toEqual([["writing"], ["failed", "Could not write this reel. Try again."]]);
  });
  it("does nothing for a reel that is gone", async () => {
    m.getReelForRun.mockResolvedValue(null);
    const d = draws();
    await runReelBoard(payload(), { write: write(), draw: d });
    expect(d).not.toHaveBeenCalled();
    expect(m.setReelStatus).not.toHaveBeenCalled();
  });
  it("bills a redraw to whoever pressed it, and the one who started the reel when nobody is named", async () => {
    stored = reel({ status: "drawing" });
    const d = draws();
    await runReelBoard({ ...payload(["shot-1"]), userId: null }, { write: write(), draw: d });
    expect(d.mock.calls[0][0].userId).toBe("u1");
  });
  it("does nothing when the reel has been started again since this run was queued: no script, no sketch, no charge", async () => {
    m.takeReel.mockResolvedValue(false);
    const [w, d] = [write(), draws()];
    await runReelBoard(payload(), { write: w, draw: d });
    expect(m.takeReel).toHaveBeenCalledWith("r1", "tok-1");
    expect(w).not.toHaveBeenCalled();
    expect(d).not.toHaveBeenCalled();
    expect(m.setReelStatus).not.toHaveBeenCalled();
    expect(m.getReelForRun).not.toHaveBeenCalled();
  });
});

describe("runReelBoard: the reel's avatar (D715)", () => {
  const PERSON = { url: "https://s/person.png", description: "An Indian woman" };

  it("makes it once, after the script and before any sketch, and every sketch is drawn from it", async () => {
    const order: string[] = [];
    const w = vi.fn(async (...given: [Reel, unknown, unknown]) => { order.push("script"); return given[0].shots.map((s) => ({ ...s.text, seconds: 3, sound: "Room", line: "Hi", speaker: "Her" })); });
    const person = vi.fn(async (given: { orgId: string; userId: string | null; userEmail: string | null }) => { order.push(`person:${given.orgId}`); return PERSON; });
    const d = vi.fn(async ({ shot: s }: { shot: ReelShot; reel: Reel }) => { order.push("sketch"); sketch(s.id, "ready"); });
    await runReelBoard(payload(), { write: w, draw: d as never, person });
    expect(person).toHaveBeenCalledTimes(1);
    expect(person.mock.calls[0][0]).toMatchObject({ orgId: "o1", userId: "u9", userEmail: null });
    expect(order.slice(0, 3)).toEqual(["script", "person:o1", "sketch"]);
    expect(d.mock.calls.map((c) => c[0].reel.person)).toEqual(Array(6).fill(PERSON));
    expect(statuses().at(-1)).toEqual(["ready"]);
  });

  it("draws the board all the same when the avatar can't be made", async () => {
    const d = draws();
    await runReelBoard(payload(), { write: write(), draw: d, person: vi.fn().mockRejectedValue(new Error("provider down")) });
    expect(d).toHaveBeenCalledTimes(6);
    expect(statuses().at(-1)).toEqual(["ready"]);
  });

  it("makes none for a reel with nobody, or only hands, on screen", async () => {
    for (const onScreen of ["none", "hands"] as const) {
      stored = reel({ status: "writing", onScreen, shots: [1, 2].map(unwritten) });
      const person = vi.fn();
      await runReelBoard(payload(), { write: write(), draw: draws(), person });
      expect(person).not.toHaveBeenCalled();
    }
  });

  it("makes none on a redraw: only the run that writes the script does, so a redraw never charges for one", async () => {
    stored = reel({ status: "drawing" });
    const person = vi.fn();
    await runReelBoard(payload(), { write: write(), draw: draws(), person });
    expect(person).not.toHaveBeenCalled();
  });

  it("makes none when the reel already has one", async () => {
    stored = reel({ status: "writing", person: PERSON, shots: [1, 2].map(unwritten) });
    const person = vi.fn();
    await runReelBoard(payload(), { write: write(), draw: draws(), person });
    expect(person).not.toHaveBeenCalled();
  });
});
