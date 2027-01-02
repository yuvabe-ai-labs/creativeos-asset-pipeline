import { describe, expect, it, vi, beforeEach } from "vitest";
import { reel, shot } from "../../__tests__/fixtures";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ setSketch: vi.fn(), upload: vi.fn() }));
vi.mock("@/lib/db/reels", () => ({ setSketch: m.setSketch }));
vi.mock("@/lib/storage", () => ({ uploadReelSketch: m.upload }));
vi.mock("@/lib/image-gen/billed-run", () => ({ runBilledImageGeneration: vi.fn() }));
vi.mock("@/lib/db/credit-transactions", () => ({ CreditLimitError: class CreditLimitError extends Error {} }));

import { ModelRefusedError } from "@/lib/ai-models/runnable";
import { CreditLimitError } from "@/lib/db/credit-transactions";
import { drawSketch } from "../draw";
import { LINE_STYLE_REF } from "../line-style";

const r = reel();
const s = shot(1);
const pictures = Array.from({ length: 8 }, (_, i) => `https://x/p${i + 1}.jpg`);
const args = { reel: r, shot: s, orgId: "o1", userId: "u1" as string | null, pictures, cap: 5 };
const ok = () => vi.fn().mockResolvedValue({ generation: { id: "g1", output_snapshot: "https://s/sketch.png" }, creditsCharged: 12 });

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("drawSketch", () => {
  it("marks the shot drawing, draws it for the reel with the fixed model, and leaves it ready with its picture", async () => {
    const run = ok();
    await drawSketch(args, { run });
    expect(m.setSketch.mock.calls).toEqual([["shot-1", { status: "drawing" }], ["shot-1", { status: "ready", url: "https://s/sketch.png", generationId: "g1" }]]);
    expect(run.mock.calls[0][0]).toMatchObject({ owner: { reelId: r.id }, orgId: "o1", clientId: r.clientId, userId: "u1", userEmail: null,
      modelId: "gemini:gemini-nano-banana-3", aspect: "9:16" });
    expect(run.mock.calls[0][0].inputsSnapshot).toMatchObject({ slot: "reel-sketch", shotId: "shot-1" });
  });
  it("sends the product's first pictures up to the model's room for them, then the line style last", async () => {
    const run = ok();
    await drawSketch(args, { run });
    const sent = run.mock.calls[0][0];
    expect(sent.referenceUrls).toEqual([...pictures.slice(0, 5), LINE_STYLE_REF.dataUrl]);
    expect(sent.inputsSnapshot.referenceUrls).toEqual([...pictures.slice(0, 5), LINE_STYLE_REF.id]);
    expect(sent.prompt).toContain("Reference images 1 to 5 show the product");
    expect(sent.inputsSnapshot.prompt).toBe(sent.prompt);
  });
  it("stores the picture under the reel and the shot", async () => {
    const run = ok();
    m.upload.mockResolvedValue({ url: "u" });
    await drawSketch(args, { run });
    await run.mock.calls[0][0].store(Buffer.from("x"), "image/png");
    expect(m.upload).toHaveBeenCalledWith({ clientId: r.clientId, reelId: r.id, shotId: "shot-1", ext: "png", body: Buffer.from("x"), contentType: "image/png" });
  });
  it("leaves the shot failed with the model's own sentence when it refuses, and does not throw", async () => {
    await drawSketch(args, { run: vi.fn().mockRejectedValue(new ModelRefusedError("This model can't run right now.")) });
    expect(m.setSketch).toHaveBeenLastCalledWith("shot-1", { status: "failed", error: "This model can't run right now." });
  });
  it("never shows a provider's raw error", async () => {
    await drawSketch(args, { run: vi.fn().mockRejectedValue(new Error("503 upstream connect error at gemini-edge-7")) });
    expect(m.setSketch).toHaveBeenLastCalledWith("shot-1", { status: "failed", error: "The generation failed. Please try again." });
  });
  it("leaves the shot failed and throws on when credits ran out, so the board stops", async () => {
    const out = new CreditLimitError("Your agency has used its credits.");
    await expect(drawSketch(args, { run: vi.fn().mockRejectedValue(out) })).rejects.toBe(out);
    expect(m.setSketch).toHaveBeenLastCalledWith("shot-1", { status: "failed", error: "Your agency has used its credits." });
  });
});

describe("drawSketch: the reel's avatar (D715)", () => {
  const person = { url: "https://s/person.png", description: "d" };

  it("sends the avatar's picture after the product's, in one of the model's places, and says which it is", async () => {
    const run = ok();
    await drawSketch({ ...args, reel: reel({ person }) }, { run });
    const sent = run.mock.calls[0][0];
    expect(sent.referenceUrls).toEqual([...pictures.slice(0, 4), person.url, LINE_STYLE_REF.dataUrl]);
    expect(sent.prompt).toContain("Reference image 5 shows the person on screen");
    expect(sent.inputsSnapshot.referenceUrls).toEqual([...pictures.slice(0, 4), person.url, LINE_STYLE_REF.id]);
  });

  it("never sends it for hands or nobody on screen", async () => {
    for (const onScreen of ["hands", "none"] as const) {
      const run = ok();
      await drawSketch({ ...args, reel: reel({ person, onScreen }) }, { run });
      expect(run.mock.calls[0][0].referenceUrls).not.toContain(person.url);
    }
  });
});

describe("drawSketch: a redraw from a note (D750)", () => {
  const earlier = { url: "https://s/old-sketch.png", changed: ["movement" as const] };
  const person = { url: "https://s/person.png", description: "d" };

  it("sends the sketch it replaces after the person's picture, in one of the model's places, and names it", async () => {
    const run = ok();
    await drawSketch({ ...args, reel: reel({ person }), earlier }, { run });
    const sent = run.mock.calls[0][0];
    expect(sent.referenceUrls).toEqual([...pictures.slice(0, 3), person.url, earlier.url, LINE_STYLE_REF.dataUrl]);
    expect(sent.inputsSnapshot.referenceUrls).toEqual([...pictures.slice(0, 3), person.url, earlier.url, LINE_STYLE_REF.id]);
    expect(sent.prompt).toContain("Reference image 5 is the earlier sketch of this same shot");
    expect(sent.prompt).toContain("Change only what these words of the shot now say differently: Movement.");
  });
  it("a model with no room for it is drawn as before", async () => {
    const run = ok();
    await drawSketch({ ...args, cap: 0, earlier }, { run });
    expect(run.mock.calls[0][0].referenceUrls).toEqual([LINE_STYLE_REF.dataUrl]);
    expect(run.mock.calls[0][0].prompt).not.toContain("earlier sketch");
  });
  it("a plain redraw sends no earlier sketch", async () => {
    const run = ok();
    await drawSketch({ ...args, earlier: null }, { run });
    expect(run.mock.calls[0][0].prompt).not.toContain("earlier sketch");
  });
});
