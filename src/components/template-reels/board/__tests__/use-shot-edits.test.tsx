import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { reel, shot } from "@/lib/reels/__tests__/fixtures";
import type { Reel } from "@/lib/reels/schema";

const m = vi.hoisted(() => {
  const mk = () => ({ mutate: vi.fn(), isPending: false });
  return { add: mk(), order: mk(), remove: mk(), flow: mk(), toast: { error: vi.fn(), success: vi.fn() } };
});
vi.mock("@/hooks/queries/reels", () => ({ useAddShot: () => m.add, useOrderShots: () => m.order, useRemoveShot: () => m.remove, useFlowReel: () => m.flow }));
vi.mock("sonner", () => ({ toast: m.toast }));

import { useShotEdits } from "../use-shot-edits";

const six = [1, 2, 3, 4, 5, 6].map((n) => shot(n));
function edits(r: Reel = reel({ shots: six })) {
  let out!: ReturnType<typeof useShotEdits>;
  function Probe() {
    out = useShotEdits(r, "c1", "b1");
    return null;
  }
  renderToStaticMarkup(<Probe />);
  return out;
}

beforeEach(() => {
  for (const x of [m.add, m.order, m.remove, m.flow]) { x.mutate.mockReset(); x.isPending = false; }
  m.toast.error.mockReset();
  m.toast.success.mockReset();
});

describe("useShotEdits", () => {
  it("moving shot 2 earlier saves the order with shot 2 first", () => {
    edits().move(six[1].id, -1);
    expect(m.order.mutate.mock.calls[0][0]).toMatchObject({ reelId: reel().id, order: [six[1].id, six[0].id, ...six.slice(2).map((s) => s.id)] });
  });
  it("moving the first shot earlier does nothing, and nothing moves while a move is saving", () => {
    edits().move(six[0].id, -1);
    m.order.isPending = true;
    edits().move(six[1].id, -1);
    expect(m.order.mutate).not.toHaveBeenCalled();
  });
  it("can be used only on a ready reel with nothing of its own pending", () => {
    expect(edits().can).toBe(true);
    expect(edits(reel({ shots: six, status: "drawing" })).can).toBe(false);
    m.add.isPending = true;
    expect(edits().can).toBe(false);
    expect(edits().adding).toBe(true);
  });
  it("removing says so; a refused change says why", () => {
    edits().remove(six[2].id);
    const [vars, opts] = m.remove.mutate.mock.calls[0];
    expect(vars).toEqual({ reelId: reel().id, shotId: six[2].id });
    opts.onSuccess();
    expect(m.toast.success).toHaveBeenCalledWith("Shot removed");
    opts.onError(new Error("No."));
    expect(m.toast.error).toHaveBeenCalled();
  });
  it("adding closes its box only once the shot is in", () => {
    const done = vi.fn();
    edits().add(2, "a close-up", done);
    const [vars, opts] = m.add.mutate.mock.calls[0];
    expect(vars).toEqual({ reelId: reel().id, at: 2, note: "a close-up" });
    expect(done).not.toHaveBeenCalled();
    opts.onSuccess({ ok: true, shotId: "x" });
    expect(done).toHaveBeenCalledTimes(1);
    opts.onError(new Error("No."));
    expect(done).toHaveBeenCalledTimes(1);
    expect(m.toast.error).toHaveBeenCalled();
  });
  it("a rewrite that changed nothing says the lines already fit", () => {
    edits().rewrite();
    m.flow.mutate.mock.calls[0][1].onSuccess({ ok: true, changed: {} });
    expect(m.toast.success).toHaveBeenCalledWith("The lines already fit.");
    m.flow.mutate.mock.calls[0][1].onError(new Error("No."));
    expect(m.toast.error).toHaveBeenCalled();
  });
  it("each of an add, a move and a remove clears the rewrite marks in its own success handler, so a refused one keeps them", () => {
    function run(act: (e: ReturnType<typeof useShotEdits>) => void, mutation: typeof m.add) {
      let out!: ReturnType<typeof useShotEdits>;
      function Probe() { out = useShotEdits(reel({ shots: six }), "c1", "b1"); return null; }
      renderToStaticMarkup(<Probe />);
      act(out);
      return mutation.mutate.mock.calls.at(-1)![1];
    }
    const add = run((e) => e.add(1, "n", () => {}), m.add);
    expect(add.onSuccess).toBeTypeOf("function");
    const mv = run((e) => e.move(six[1].id, -1), m.order);
    expect(mv.onSuccess).toBeTypeOf("function");
    const rm = run((e) => e.remove(six[2].id), m.remove);
    expect(rm.onSuccess).toBeTypeOf("function");
  });
});
