import { describe, it, expect, vi, beforeEach } from "vitest";
import { SEEDANCE_FACE_MODEL_ID } from "@/lib/avatars/constants";
import type { CompositeRef } from "@/lib/composite/references";

vi.mock("server-only", () => ({}));

const stored: Record<string, unknown> = { instruction: "" };
vi.mock("@/lib/api/route-helpers", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/route-helpers")>("@/lib/api/route-helpers");
  return {
    ...actual,
    withNode: (_req: Request, _params: unknown, _guard: unknown, fn: (...a: unknown[]) => Promise<Response>) =>
      fn("node-1", { data: stored }, { userId: "u1", email: "u@x.com" }, "client-1", "org-1"),
  };
});

const AVATAR_REF: CompositeRef = { nodeId: "n-av", name: "Riya", role: "avatar", position: 1, image: { url: "https://cdn/front.png" } };
const SHEET_REF: CompositeRef = { nodeId: "n-av:sheet", name: "Riya sheet", role: "avatar-sheet", position: 2, image: { url: "https://cdn/sheet.png" } };
const FILE_REF: CompositeRef = { nodeId: "n-file", name: "Sandals.png", role: "image", position: 3, image: { url: "https://cdn/sandals.png" } };
const loadCompositeInputs = vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => ({}) as unknown);
vi.mock("@/lib/composite/load-inputs", () => ({ loadCompositeInputs: (...a: unknown[]) => loadCompositeInputs(...a) }));

const cat = vi.hoisted(() => ({
  value: null as import("@/lib/ai-models/types").AiCatalog | null,
  fail: null as Error | null,
}));
vi.mock("@/lib/ai-models/catalog", async () => {
  const { seededModelCatalog } = await import("@/lib/ai-models/test-catalog");
  return {
    getAiCatalog: async () => {
      if (cat.fail) throw cat.fail;
      return cat.value ?? seededModelCatalog();
    },
  };
});
vi.mock("@/lib/image-gen/adapters", async () => {
  const { stubAdapters } = await import("@/lib/ai-models/test-catalog");
  return { imageAdapters: stubAdapters("image", async () => { throw new Error("a route never generates"); }) };
});

const start = vi.fn<(...a: unknown[]) => Promise<Response>>(
  async () => new Response(JSON.stringify({ generationId: "g1" }), { status: 202 }),
);
vi.mock("@/lib/image-gen/start-generation", () => ({
  startImageGeneration: (...a: unknown[]) => start(...a),
}));

const getVersionById = vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => null);
const getStoryboardVersionInputs = vi.fn<(...a: unknown[]) => Promise<unknown>>(async () => null);
vi.mock("@/lib/db/versions", () => ({
  getVersionById: (...a: unknown[]) => getVersionById(...a),
  getStoryboardVersionInputs: (...a: unknown[]) => getStoryboardVersionInputs(...a),
}));

import { POST } from "./route";
import { COMPOSITE_PROMPT_ID } from "@/prompts/composite-generate";

const post = (body: unknown) =>
  POST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: "node-1" }),
  });

/** What the generation was started with. */
const sent = () => start.mock.calls[0][0] as { prompt: string; referenceUrls: string[]; mask?: { base64: string; mime: string }; inputsUsed: Record<string, unknown>; modelId: string };

beforeEach(() => {
  vi.clearAllMocks();
  cat.value = null;
  cat.fail = null;
  for (const k of Object.keys(stored)) delete stored[k];
  stored.instruction = "";
  loadCompositeInputs.mockResolvedValue({ ok: true, refs: [AVATAR_REF, SHEET_REF, FILE_REF], avatarIds: ["av-1"], contexts: [] });
});

describe("POST composite-generate (D312)", () => {
  it("answers a catalog failure with plain copy and no raw message", async () => {
    cat.fail = new Error("relation ai_models does not exist");
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await post({ instruction: "x" });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Could not load the models. Try again." });
    expect(start).not.toHaveBeenCalled();
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it("refuses a retired model before anything starts (D563)", async () => {
    const res = await post({ instruction: "x", modelId: "openai:gpt-image-1" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("This model was retired. Pick another.");
    expect(start).not.toHaveBeenCalled();
  });

  // D563 — a hidden model keeps running on the node that already uses it (its data.modelId).
  it("runs a hidden model on the node that already uses it, and refuses it on any other", async () => {
    const { seededModelCatalog, withModel } = await import("@/lib/ai-models/test-catalog");
    cat.value = withModel(seededModelCatalog(), "gemini:gemini-3-pro-image", { status: "hidden" });
    loadCompositeInputs.mockResolvedValue({ ok: true, refs: [FILE_REF], avatarIds: [], contexts: [] });

    stored.modelId = "gemini:gemini-3-pro-image";
    expect((await post({ instruction: "on a desk", modelId: "gemini:gemini-3-pro-image" })).status).toBe(202);

    stored.modelId = SEEDANCE_FACE_MODEL_ID;
    const refused = await post({ instruction: "on a desk", modelId: "gemini:gemini-3-pro-image" });
    expect(refused.status).toBe(400);
    expect((await refused.json()).error).toBe("This model isn't available. Pick another.");
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("refuses with no instruction, before reserving", async () => {
    const res = await post({ instruction: "   " });
    expect(res.status).toBe(400);
    expect(start).not.toHaveBeenCalled();
  });

  it("uses the instruction from the request body over the stored one", async () => {
    stored.instruction = "stale words";
    await post({ instruction: "fresh words", modelId: SEEDANCE_FACE_MODEL_ID });
    expect(sent().prompt).toContain("fresh words");
    expect(sent().prompt).not.toContain("stale words");
  });

  it("falls back to the stored instruction when the body has none", async () => {
    stored.instruction = "stored words";
    await post({ modelId: SEEDANCE_FACE_MODEL_ID });
    expect(sent().prompt).toContain("stored words");
  });

  it("refuses a dangling mention, naming it, before reserving", async () => {
    const res = await post({ instruction: "@[Avatar: Zoe](gone) in a kitchen", modelId: SEEDANCE_FACE_MODEL_ID });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("'Zoe'");
    expect(start).not.toHaveBeenCalled();
  });

  it("refuses when an avatar cannot contribute a face", async () => {
    loadCompositeInputs.mockResolvedValue({ ok: false, error: "Riya has no front image yet — finish them in the Avatar Studio." });
    const res = await post({ instruction: "x", modelId: SEEDANCE_FACE_MODEL_ID });
    expect(res.status).toBe(400);
    expect(start).not.toHaveBeenCalled();
  });

  it("allows Nano Banana with an avatar wired — the operator chooses (D312)", async () => {
    const res = await post({ instruction: "x", modelId: "gemini:gemini-3-pro-image" });
    expect(res.status).toBe(202);
    expect(sent().modelId).toBe("gemini:gemini-3-pro-image");
  });

  it("defaults to Nano Banana 3 when the request names no model (D631)", async () => {
    await post({ instruction: "x" });
    expect(sent().modelId).toBe("gemini:gemini-nano-banana-3");
  });

  it("allows any model when no avatar is wired", async () => {
    loadCompositeInputs.mockResolvedValue({ ok: true, refs: [FILE_REF], avatarIds: [], contexts: [] });
    const res = await post({ instruction: "on a desk", modelId: "gemini:gemini-3-pro-image" });
    expect(res.status).toBe(202);
  });

  it("generates with zero references — a background from text alone", async () => {
    loadCompositeInputs.mockResolvedValue({ ok: true, refs: [], avatarIds: [], contexts: [] });
    const res = await post({ instruction: "an empty bedroom, four angles" });
    expect(res.status).toBe(202);
    expect(sent().referenceUrls).toEqual([]);
  });

  it("refuses more images than the model takes, without slicing", async () => {
    const { seededModelCatalog, withModel } = await import("@/lib/ai-models/test-catalog");
    const base = seededModelCatalog();
    const lite = base.models.find((x) => x.id === SEEDANCE_FACE_MODEL_ID)!;
    cat.value = withModel(base, SEEDANCE_FACE_MODEL_ID, { capabilities: { ...lite.capabilities, maxReferenceImages: 2 } });
    loadCompositeInputs.mockResolvedValue({ ok: true, refs: [FILE_REF, { ...FILE_REF, nodeId: "b", position: 2 }, { ...FILE_REF, nodeId: "c", position: 3 }], avatarIds: [], contexts: [] });
    const res = await post({ instruction: "x", modelId: SEEDANCE_FACE_MODEL_ID });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toContain("3 reference images");
    expect(start).not.toHaveBeenCalled();
  });

  it("sends the avatar's front and sheet first, then the rest, and resolves chips to positions", async () => {
    await post({ instruction: "@[Avatar: Riya](n-av) holding @[File: Sandals.png](n-file)", modelId: SEEDANCE_FACE_MODEL_ID });
    const call = sent();
    expect(call.referenceUrls).toEqual(["https://cdn/front.png", "https://cdn/sheet.png", "https://cdn/sandals.png"]);
    expect(call.prompt).toContain("Riya (image 1) holding Sandals.png (image 3)");
  });

  // D320 — a shot chip carries no image, so it must not read as dangling; its text reaches the prompt.
  it("reads a mentioned shot from a wired script as context", async () => {
    loadCompositeInputs.mockResolvedValue({
      ok: true,
      refs: [FILE_REF],
      avatarIds: [],
      contexts: [
        {
          nodeId: "s",
          type: "script",
          title: "Launch reel",
          notes: "",
          shots: [
            { id: "s:shot:1", label: "Shot 1", text: "Opens the box." },
            { id: "s:shot:2", label: "Shot 2", text: "Sandals on the floor.", seconds: 2 },
          ],
        },
      ],
    });
    const res = await post({ instruction: "@[File: Sandals.png](n-file) for @[Shot: Launch reel · Shot 2](s:shot:2)" });
    expect(res.status).toBe(202);
    const { prompt } = sent();
    expect(prompt).toContain("for Shot 2 of Launch reel (see the shot context)");
    expect(prompt).toContain("Shot 2 (2s): Sandals on the floor.");
    expect(prompt).not.toContain("Opens the box.");
  });

  it("starts the generation with the avatar recorded in its inputs", async () => {
    const res = await post({ instruction: "x", modelId: SEEDANCE_FACE_MODEL_ID });
    expect(res.status).toBe(202);
    expect(sent().inputsUsed).toMatchObject({ avatarIds: ["av-1"], promptId: COMPOSITE_PROMPT_ID });
  });

  describe("edit (D312)", () => {
    beforeEach(() => {
      getVersionById.mockResolvedValue({ id: "v-base", node_id: "node-1", output: "https://cdn/base.png" });
    });

    it("edits the current picture: base first, then the ticked references, with the edit template", async () => {
      const res = await post({ instruction: "the cup", modelId: SEEDANCE_FACE_MODEL_ID, edit: { baseVersionId: "v-base", intent: "remove", extraIds: ["n-file"] } });
      expect(res.status).toBe(202);
      expect(sent().referenceUrls).toEqual(["https://cdn/base.png", "https://cdn/sandals.png"]);
      expect(sent().prompt).toMatch(/^Using the provided image, remove the cup\./);
      expect(sent().inputsUsed).toMatchObject({ mode: "edit", baseVersionId: "v-base", intent: "remove" });
    });

    it("a mentioned reference joins the edit even when not ticked", async () => {
      await post({ instruction: "@[File: Sandals.png](n-file) in his hand", edit: { baseVersionId: "v-base", intent: "add" } });
      expect(sent().referenceUrls).toEqual(["https://cdn/base.png", "https://cdn/sandals.png"]);
      expect(sent().prompt).toContain("Sandals.png (image 2) in his hand");
    });

    it("keeps the person when an avatar is wired", async () => {
      await post({ instruction: "the background warmer", edit: { baseVersionId: "v-base", intent: "modify" } });
      expect(sent().prompt).toMatch(/^Using the provided image, change only the background warmer/);
      expect(sent().prompt).toMatch(/same face/);
    });

    it("sends the operator's hand-edited prompt, with the rules still appended after it", async () => {
      await post({ instruction: "x", edit: { baseVersionId: "v-base", prompt: "MY EXACT PROMPT" } });
      expect(sent().prompt.startsWith("MY EXACT PROMPT")).toBe(true);
      expect(sent().prompt).toMatch(/Rules:/);
      expect(sent().prompt).toMatch(/same face/);
    });

    it("refuses a base that is not one of this node's versions, before reserving", async () => {
      getVersionById.mockResolvedValue({ id: "v-x", node_id: "other-node", output: "https://cdn/x.png" });
      const res = await post({ instruction: "x", edit: { baseVersionId: "v-x" } });
      expect(res.status).toBe(400);
      expect(start).not.toHaveBeenCalled();
    });

    it("sends a painted region to a model that takes a mask, and says so in the prompt", async () => {
      const res = await post({
        instruction: "the mug",
        modelId: "openai:gpt-image-2",
        edit: { baseVersionId: "v-base", intent: "remove", maskBase64: "AAAA", maskMime: "image/png" },
      });
      expect(res.status).toBe(202);
      expect(sent().mask).toEqual({ base64: "AAAA", mime: "image/png" });
      expect(sent().prompt).toMatch(/selected \(masked\) region/);
      expect(sent().inputsUsed).toMatchObject({ masked: true });
    });

    it("refuses a painted region that is not a PNG, before reserving", async () => {
      const res = await post({
        instruction: "the mug",
        modelId: "openai:gpt-image-2",
        edit: { baseVersionId: "v-base", intent: "remove", maskBase64: "AAAA", maskMime: "image/jpeg" },
      });
      expect(res.status).toBe(400);
      expect(start).not.toHaveBeenCalled();
    });

    it("refuses a painted region on a model that cannot take one, before reserving", async () => {
      const res = await post({
        instruction: "the mug",
        modelId: SEEDANCE_FACE_MODEL_ID,
        edit: { baseVersionId: "v-base", intent: "remove", maskBase64: "AAAA" },
      });
      expect(res.status).toBe(400);
      expect(start).not.toHaveBeenCalled();
    });
  });
});

// D454 — a storyboard Composite redraws as its panel was drawn, until the operator makes it real.
describe("POST composite-generate on a storyboard Composite (D454)", () => {
  const PANEL_PROMPT = "Draw a loose marker sketch.\n\nThis shot: he checks his watch. Reference image 1 shows Maya.";
  beforeEach(() => {
    stored.storyboardPanel = "S1";
    getStoryboardVersionInputs.mockResolvedValue({
      source: "storyboard", prompt: PANEL_PROMPT, referenceImageUrls: ["https://cdn/maya.png", "https://cdn/house-style.jpg"],
    });
    loadCompositeInputs.mockResolvedValue({ ok: true, refs: [FILE_REF], avatarIds: [], contexts: [] });
  });

  it("redraws with the panel's pictures first, then what is wired, and the prompt as written", async () => {
    const res = await post({ instruction: PANEL_PROMPT, modelId: "gemini:gemini-3-pro-image" });
    expect(res.status).toBe(202);
    expect(getStoryboardVersionInputs).toHaveBeenCalledWith("node-1");
    expect(sent().referenceUrls).toEqual(["https://cdn/maya.png", "https://cdn/house-style.jpg", "https://cdn/sandals.png"]);
    expect(sent().prompt).toBe(PANEL_PROMPT);
    expect(sent().inputsUsed).toMatchObject({ mode: "storyboard", promptId: "storyboard-panel" });
  });

  it("numbers a mentioned wired picture after the panel's own", async () => {
    await post({ instruction: `${PANEL_PROMPT} Hold @[File: Sandals.png](n-file).`, modelId: "gemini:gemini-3-pro-image" });
    expect(sent().prompt).toContain("Sandals.png (image 3)");
  });

  it("is an ordinary composite once the drawing-style paragraph is gone", async () => {
    await post({ instruction: "A real photo of him checking his watch.", modelId: "gemini:gemini-3-pro-image" });
    expect(sent().referenceUrls).toEqual(["https://cdn/sandals.png"]);
    expect(sent().inputsUsed).toMatchObject({ promptId: COMPOSITE_PROMPT_ID });
  });

  it("never looks for a recipe on an ordinary composite", async () => {
    delete stored.storyboardPanel;
    await post({ instruction: PANEL_PROMPT, modelId: "gemini:gemini-3-pro-image" });
    expect(getStoryboardVersionInputs).not.toHaveBeenCalled();
  });
});

// D626 — Make real: the sketch redrawn as a real photograph from the pictures it was drawn from.
describe("POST composite-generate: Make real (D626)", () => {
  beforeEach(() => {
    stored.storyboardPanel = "S1";
    getVersionById.mockResolvedValue({ id: "v-sketch", node_id: "node-1", output: "https://cdn/sketch.png" });
    getStoryboardVersionInputs.mockResolvedValue({
      source: "storyboard", prompt: "Draw a sketch.",
      referenceImageUrls: ["https://cdn/maya-front.png", "https://cdn/maya-left.png", "https://cdn/pack.png", "https://cdn/clients/c/scripts/s/assets/house-style-v1.jpg"],
    });
    loadCompositeInputs.mockResolvedValue({ ok: true, refs: [FILE_REF], avatarIds: [], contexts: [] });
  });
  const real = (drawnFrom?: string[]) =>
    post({ instruction: "the same framing", modelId: "gemini:gemini-3-pro-image", edit: { baseVersionId: "v-sketch", intent: "real", ...(drawnFrom ? { drawnFrom } : {}) } });

  it("sends the sketch, then every picture it was drawn from without the house style, with the real-photo template and the person rule", async () => {
    const res = await real();
    expect(res.status).toBe(202);
    expect(sent().referenceUrls).toEqual(["https://cdn/sketch.png", "https://cdn/maya-front.png", "https://cdn/maya-left.png", "https://cdn/pack.png"]);
    expect(sent().prompt).toMatch(/^Image 1 is a storyboard sketch\. Use it only for its framing/);
    expect(sent().prompt).toMatch(/never a drawing/);
    expect(sent().prompt).toMatch(/same face/);
    expect(sent().inputsUsed).toMatchObject({ mode: "edit", intent: "real" });
  });

  it("sends only the drawn-from pictures the operator kept, and never one the sketch was not drawn from", async () => {
    await real(["https://cdn/pack.png", "https://evil/other.png"]);
    expect(sent().referenceUrls).toEqual(["https://cdn/sketch.png", "https://cdn/pack.png"]);
  });

  it("refuses when nothing is left to make it real from, before reserving", async () => {
    const res = await real([]);
    expect(res.status).toBe(400);
    expect(start).not.toHaveBeenCalled();
  });
});
