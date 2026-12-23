import { describe, it, expect, vi, beforeEach } from "vitest";
import type { MultishotPlan } from "@/lib/nodes/multishot-plan";
import type { MultishotCut } from "@/lib/nodes/multishot-cuts";
import { checkLadder, multishotCapabilityFor } from "@/lib/nodes/multishot-models";
import { seededPrice } from "@/lib/ai-models/test-prices";
import { KLING_OMNI_MODEL_ID, GEMINI_OMNI_MODEL_ID, GEMINI_OMNI_11_MODEL_ID } from "@/lib/ai-models/model-ids";

vi.mock("server-only", () => ({}));
const cat = vi.hoisted(() => ({ value: null as import("@/lib/ai-models/types").AiCatalog | null }));
vi.mock("@/lib/ai-models/catalog", async () => {
  const { seededModelCatalog } = await import("@/lib/ai-models/test-catalog");
  return { getAiCatalog: async () => cat.value ?? seededModelCatalog() };
});
vi.mock("@/lib/video-gen/adapters", async () => {
  const { stubAdapters } = await import("@/lib/ai-models/test-catalog");
  return { videoAdapters: stubAdapters("video", async () => { throw new Error("a route never generates"); }) };
});
vi.mock("@/lib/ai-models/run-price", async () => (await import("@/lib/ai-models/test-run-price")).runPriceMock());
const editorLock = vi.hoisted(() => ({ value: null as null | "editor" | "dub" }));
vi.mock("@/lib/db/generation-lock", () => ({ getEditorGenerationLock: async () => editorLock.value }));

// withNode hands the handler (nodeId, node, caller, clientId, orgId) once auth has passed — same
// bypass multishot-prompt/route.test.ts uses, since real withNode needs a live Supabase mock and
// this route's own logic (the D236/D97 guards) is what's under test, not the auth wrapper.
vi.mock("@/lib/api/route-helpers", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/route-helpers")>(
    "@/lib/api/route-helpers",
  );
  return {
    ...actual,
    withNode: (
      req: Request,
      _params: unknown,
      _guard: unknown,
      fn: (
        nodeId: string,
        node: unknown,
        caller: { userId: string; email: string },
        clientId: string,
        orgId: string,
      ) => Promise<Response>,
    ) => fn("vg", {}, { userId: "u1", email: "u@x.com" }, "client-1", "org-1"),
  };
});

// The upstream graph under test: video-gen "vg" <- multishot-prompt "mp" <- { image-gen "ig" (a
// reference image), multishot "ms" (the cut list + targetModel) }. Same shape as the GRAPH in
// upstream-images/route.test.ts, which this file follows as its harness pattern.
type Row = {
  nodeId: string;
  type: string;
  data: Record<string, unknown>;
  activeOutput: unknown;
  versionId: string | null;
};

// `import { POST } from "./route"` below is a real ES import, and ES imports execute before any
// other top-level statement in the module regardless of where they're written — so every mock
// fn a `vi.mock` factory closes over must be created via `vi.hoisted`, not a plain `const`, or
// route.ts's own transitive imports run before that `const` initializes ("Cannot access before
// initialization").
const mocks = vi.hoisted(() => ({
  graph: {} as Record<string, Row[]>,
  insertGeneration: vi.fn(async () => ({ id: "gen-1", created_at: new Date().toISOString() })),
  failGeneration: vi.fn(async () => undefined),
  reserveCredits: vi.fn(async () => ({ ok: true })),
  refundReservation: vi.fn(async () => undefined),
  triggerTask: vi.fn(async (_taskId: string, _payload: { params: Record<string, unknown> }) => ({
    id: "run-1",
  })),
}));

// D236 — `targetModel` is the MULTISHOT NODE's current setting; `planTargetModel` is the stamp on
// the plan itself, which is what every guard actually reads. They default to the same value
// because that is the state a freshly generated plan is in; the divergence tests pass them apart
// on purpose, which is the whole point of the stamp. `null` = an unstamped plan, i.e. one written
// before the stamp existed — which means Gemini Omni.
function buildGraph(
  cuts: MultishotCut[],
  targetModel: string,
  plan: MultishotPlan,
  planTargetModel: string | null = targetModel,
): Record<string, Row[]> {
  const stampedPlan: MultishotPlan =
    planTargetModel === null ? plan : { ...plan, targetModel: planTargetModel };
  return {
    vg: [
      { nodeId: "mp", type: "multishot-prompt", data: {}, activeOutput: stampedPlan, versionId: "v1" },
    ],
    mp: [
      { nodeId: "ig", type: "image-gen", data: {}, activeOutput: "https://img.example/ref.png", versionId: "v2" },
      { nodeId: "ms", type: "multishot", data: { cuts, targetModel }, activeOutput: null, versionId: null },
    ],
  };
}

vi.mock("@/lib/db/nodes", () => ({
  getUpstreamOutputs: vi.fn(async (nodeId: string) => mocks.graph[nodeId] ?? []),
}));

vi.mock("@/lib/db/generations", () => ({
  insertGeneration: mocks.insertGeneration,
  failGeneration: mocks.failGeneration,
}));

vi.mock("@/lib/db/credit-transactions", () => ({
  reserveCredits: mocks.reserveCredits,
  refundReservation: mocks.refundReservation,
  CreditLimitError: class CreditLimitError extends Error {},
}));

vi.mock("@trigger.dev/sdk/v3", () => ({
  tasks: { trigger: mocks.triggerTask },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { POST } from "./route";

function post(body: unknown) {
  return POST(new Request("http://x/api/nodes/vg/video-generate", { method: "POST", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: "vg" }),
  });
}

const PLAN: MultishotPlan = {
  version: 1,
  look: "Warm low sun from camera-left.",
  beats: [
    { cutId: "c1", text: "Tight on a hand lifting keys." },
    { cutId: "c2", text: "A cab door swings open." },
  ],
};

// Legal on Kling 3.0 Omni: 2 cuts, total 12s (window is 3-15s).
const LEGAL_KLING_CUTS: MultishotCut[] = [
  { id: "c1", text: "keys", seconds: 5 },
  { id: "c2", text: "cab", seconds: 7 },
];

// Illegal on Kling 3.0 Omni: total 18s, over the 15s ceiling.
const ILLEGAL_KLING_CUTS: MultishotCut[] = [
  { id: "c1", text: "keys", seconds: 9 },
  { id: "c2", text: "cab", seconds: 9 },
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.graph = {};
  cat.value = null;
});

describe("POST video-generate — retired models (D563)", () => {
  it.each(["veo:veo-3.1-lite", "veo:veo-3.1-fast", "veo:veo-3.1"])(
    "refuses %s before any generation is recorded",
    async (modelId) => {
      const res = await post({ modelId, params: {}, imageRoles: {} });

      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("This model was retired. Pick another.");
      expect(mocks.insertGeneration).not.toHaveBeenCalled();
      expect(mocks.reserveCredits).not.toHaveBeenCalled();
      expect(mocks.triggerTask).not.toHaveBeenCalled();
    },
  );

  it("refuses a model with no adapter in this build without naming it", async () => {
    const { seededModelCatalog, withModel } = await import("@/lib/ai-models/test-catalog");
    cat.value = withModel(seededModelCatalog(), KLING_OMNI_MODEL_ID, { adapterKey: "video:not-in-this-build" });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await post({ modelId: KLING_OMNI_MODEL_ID, params: {}, imageRoles: {} });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("This model isn't available. Pick another.");
    expect(mocks.insertGeneration).not.toHaveBeenCalled();
    err.mockRestore();
  });
});

describe("POST video-generate — the default model (D565)", () => {
  it("with no modelId runs the catalog's default, the first live video model", async () => {
    const { seededModelCatalog, withModel } = await import("@/lib/ai-models/test-catalog");
    const { videoModelsFrom } = await import("@/lib/ai-models/model-lists");
    const seeded = seededModelCatalog();
    const first = videoModelsFrom(seeded).defaultId;
    cat.value = withModel(seeded, first, { status: "hidden" });
    const expected = videoModelsFrom(cat.value).defaultId;
    expect(expected).not.toBe(first);
    mocks.graph = {
      vg: [{ nodeId: "vp", type: "video-prompt", data: {}, activeOutput: "A hand lifts the keys.", versionId: "v1" }],
    };
    const res = await post({ params: {}, imageRoles: {} });
    // The run started on the new default, not the hidden one: that model's own input rule speaks
    // (a hidden default would have answered "isn't available").
    const { error } = await res.json();
    expect(error).not.toBe("This model isn't available. Pick another.");
    expect(error).toContain(videoModelsFrom(cat.value).get(expected)!.providerLabel);
    expect(mocks.insertGeneration).not.toHaveBeenCalled();
  });
});

describe("POST video-generate — multishot server backstop (D236, D97)", () => {
  it("rejects a modelId that differs from the plan's targetModel, before any generation is recorded", async () => {
    mocks.graph = buildGraph(LEGAL_KLING_CUTS, KLING_OMNI_MODEL_ID, PLAN);

    const res = await post({
      // The plan was written for Kling 3.0 Omni; this request names the other multishot model.
      modelId: GEMINI_OMNI_MODEL_ID,
      params: {},
      imageRoles: { ig: "reference" },
    });

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("Kling 3.0 Omni");

    // The whole point of where this guard sits: a rejected request must not reach
    // insertGeneration/reserveCredits, so no generation row and no credit reservation are ever
    // created for a request built on the wrong contract.
    expect(mocks.insertGeneration).not.toHaveBeenCalled();
    expect(mocks.reserveCredits).not.toHaveBeenCalled();
    expect(mocks.triggerTask).not.toHaveBeenCalled();
  });

  it("rejects a ladder illegal for the target model, with checkLadder's own reason text", async () => {
    mocks.graph = buildGraph(ILLEGAL_KLING_CUTS, KLING_OMNI_MODEL_ID, PLAN);

    const res = await post({
      modelId: KLING_OMNI_MODEL_ID,
      params: {},
      imageRoles: { ig: "reference" },
    });

    expect(res.status).toBe(400);
    const json = await res.json();

    // Computed from checkLadder itself (not re-typed here) so this assertion can't drift from the
    // one sentence multishot-models.ts says is shown on every surface, including this one.
    const cap = multishotCapabilityFor(KLING_OMNI_MODEL_ID);
    const expected = checkLadder(ILLEGAL_KLING_CUTS, cap);
    expect(expected.ok).toBe(false);
    expect(json.error).toBe(expected.ok ? "" : expected.reason);

    expect(mocks.insertGeneration).not.toHaveBeenCalled();
  });

  it("bills totalOf(cuts) as duration, not the node's own stale duration param", async () => {
    mocks.graph = buildGraph(LEGAL_KLING_CUTS, KLING_OMNI_MODEL_ID, PLAN);

    const res = await post({
      modelId: KLING_OMNI_MODEL_ID,
      // The node's own param, left at Kling's default — stale next to a 12s ladder.
      params: { duration: 5 },
      imageRoles: { ig: "reference" },
    });

    expect(res.status).toBe(202);
    expect(mocks.triggerTask).toHaveBeenCalledTimes(1);

    // Assert on the actual payload handed to the trigger call, not on a mock configuration.
    const [taskName, payload] = mocks.triggerTask.mock.calls[0];
    expect(taskName).toBe("video-generate");
    expect(payload.params.duration).toBe(12); // totalOf(LEGAL_KLING_CUTS) = 5 + 7
    expect(payload.params.duration).not.toBe(5);
  });

  // D236 — THE GUARD READS THE PLAN'S STAMP, NOT THE MULTISHOT NODE'S FIELD.
  //
  // The operator wrote an Omni plan, then switched the Multishot node's Select to Kling. Every
  // client surface coerces off the same stamp and so offers Gemini Omni, but the request under
  // test names Kling — the state a stale tab, a replayed request or a pre-fix client produces.
  // Reading the node here let it through: Kling generated and billed a payload whose beats hold
  // Omni's `<IMAGE_REF_N>` tokens as literal prose, with the reference never bound. Rejected
  // before insertGeneration and reserveCredits, so it costs nothing.
  it("rejects a request for the model the NODE now names when the PLAN was stamped for the other", async () => {
    mocks.graph = buildGraph(
      LEGAL_KLING_CUTS,
      KLING_OMNI_MODEL_ID, // the node was switched to Kling…
      PLAN,
      GEMINI_OMNI_MODEL_ID, // …after this plan had already been written by Omni's writer
    );

    const res = await post({
      modelId: KLING_OMNI_MODEL_ID,
      params: {},
      imageRoles: { ig: "reference" },
    });

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("Gemini Omni 1.2");
    expect(json.error).not.toContain("Kling 3.0 Omni");

    expect(mocks.insertGeneration).not.toHaveBeenCalled();
    expect(mocks.reserveCredits).not.toHaveBeenCalled();
    expect(mocks.triggerTask).not.toHaveBeenCalled();
  });

  // The same divergence for an UNSTAMPED plan — every plan written before the stamp existed. The
  // fallback is the DEFAULT (Gemini Omni), never the node's current field, so these old plans are
  // migrated by construction rather than by a backfill.
  it("treats an unstamped plan as Omni's and rejects a Kling request, whatever the node says", async () => {
    mocks.graph = buildGraph(LEGAL_KLING_CUTS, KLING_OMNI_MODEL_ID, PLAN, null);

    const res = await post({
      modelId: KLING_OMNI_MODEL_ID,
      params: {},
      imageRoles: { ig: "reference" },
    });

    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("Gemini Omni 1.2");
    expect(mocks.insertGeneration).not.toHaveBeenCalled();
    expect(mocks.reserveCredits).not.toHaveBeenCalled();
  });

  // The Omni lane end to end — there was no route-level test of it at all, so nothing pinned that
  // an Omni-stamped plan reaches the provider as Omni's cumulative ladder with the ladder's own
  // duration, and without Kling's `multi_shot` field (Omni declares no such param).
  it("generates the OMNI lane on the plan's own model, with the ladder's duration", async () => {
    // 3 + 5 = 8s, inside Omni's 3-10s window.
    const omniCuts: MultishotCut[] = [
      { id: "c1", text: "keys", seconds: 3 },
      { id: "c2", text: "cab", seconds: 5 },
    ];
    mocks.graph = buildGraph(omniCuts, GEMINI_OMNI_MODEL_ID, PLAN);

    const res = await post({
      modelId: GEMINI_OMNI_MODEL_ID,
      params: { duration: 5 },
      imageRoles: { ig: "reference" },
    });

    expect(res.status).toBe(202);
    expect((mocks.insertGeneration.mock.calls[0] as unknown as [object])[0]).toMatchObject({ modelPriceId: seededPrice(GEMINI_OMNI_MODEL_ID).id });
    const [, payload] = mocks.triggerTask.mock.calls[0] as [
      string,
      { params: Record<string, unknown>; prompt: string },
    ];
    expect(payload.params.duration).toBe(8);
    expect(payload.prompt).toContain("[0-3s]");
    expect(payload.prompt).not.toContain("shot 1, ");
    expect(payload.params.multi_shot).toBeUndefined();
  });

  it("refuses a model with no price before anything is recorded (D557)", async () => {
    const { seededModelCatalog, withoutPrice } = await import("@/lib/ai-models/test-catalog");
    cat.value = withoutPrice(seededModelCatalog(), GEMINI_OMNI_MODEL_ID);
    mocks.graph = buildGraph(
      [{ id: "c1", text: "keys", seconds: 3 }, { id: "c2", text: "cab", seconds: 5 }],
      GEMINI_OMNI_MODEL_ID,
      PLAN,
    );
    const res = await post({ modelId: GEMINI_OMNI_MODEL_ID, params: { duration: 5 }, imageRoles: { ig: "reference" } });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "This model has no price set, so it can't run right now." });
    expect(mocks.insertGeneration).not.toHaveBeenCalled();
  });

  it("says a run it can't price can't be priced, without naming the model, and refunds", async () => {
    const { seededModelCatalog, withPrice } = await import("@/lib/ai-models/test-catalog");
    cat.value = withPrice(seededModelCatalog(), { ...seededPrice(GEMINI_OMNI_MODEL_ID), lines: [] });
    mocks.graph = buildGraph(
      [{ id: "c1", text: "keys", seconds: 3 }, { id: "c2", text: "cab", seconds: 5 }],
      GEMINI_OMNI_MODEL_ID,
      PLAN,
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await post({ modelId: GEMINI_OMNI_MODEL_ID, params: { duration: 5 }, imageRoles: { ig: "reference" } });
    expect((await res.json()).error).toBe("This model can't be priced for these settings. Pick other settings or another model.");
    expect(log).toHaveBeenCalledWith(expect.stringContaining(GEMINI_OMNI_MODEL_ID), expect.anything());
    expect(mocks.reserveCredits).not.toHaveBeenCalled();
    expect(mocks.refundReservation).toHaveBeenCalled();
    log.mockRestore();
  });

  // D486 — Omni 1.1 and 1.2 read the same plan, so a 1.2 plan generates on 1.1 without a rewrite,
  // and its length is then measured against 1.1's own 10s window.
  it("generates an Omni 1.2 plan on Omni 1.1 when the ladder fits 1.1", async () => {
    const cuts: MultishotCut[] = [
      { id: "c1", text: "keys", seconds: 3 },
      { id: "c2", text: "cab", seconds: 5 },
    ];
    mocks.graph = buildGraph(cuts, GEMINI_OMNI_11_MODEL_ID, PLAN, GEMINI_OMNI_MODEL_ID);

    const res = await post({ modelId: GEMINI_OMNI_11_MODEL_ID, params: {}, imageRoles: { ig: "reference" } });

    expect(res.status).toBe(202);
    const [, payload] = mocks.triggerTask.mock.calls[0] as unknown as [string, { modelId: string; prompt: string }];
    expect(payload.modelId).toBe(GEMINI_OMNI_11_MODEL_ID);
    expect(payload.prompt).toContain("[0-3s]");
  });

  it("refuses an Omni 1.2 plan longer than 10s on Omni 1.1, naming 1.1's window", async () => {
    const cuts: MultishotCut[] = [
      { id: "c1", text: "keys", seconds: 7 },
      { id: "c2", text: "cab", seconds: 7 },
    ];
    mocks.graph = buildGraph(cuts, GEMINI_OMNI_11_MODEL_ID, PLAN, GEMINI_OMNI_MODEL_ID);

    const res = await post({ modelId: GEMINI_OMNI_11_MODEL_ID, params: {}, imageRoles: { ig: "reference" } });

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("14s · Gemini Omni 1.1 allows 10s.");
    expect(mocks.insertGeneration).not.toHaveBeenCalled();
  });

  // D279 — the hole this closes: renderPlan and checkPlanLimits both resolve a missing beat to
  // "", so a cut the plan does not cover renders as an EMPTY SHOT, passes every character
  // budget, and is billed. Adding a shot on the Multishot node is the first route that can
  // produce this while the prompt node stays connected.
  it("rejects a ladder the plan does not cover, before any generation is recorded", async () => {
    const threeCuts: MultishotCut[] = [
      { id: "c1", text: "keys", seconds: 5 },
      { id: "c2", text: "cab", seconds: 7 },
      { id: "c3", text: "a shot added after the prompt was written", seconds: 2 },
    ];
    mocks.graph = buildGraph(threeCuts, KLING_OMNI_MODEL_ID, PLAN); // PLAN covers c1 and c2 only

    const res = await post({
      modelId: KLING_OMNI_MODEL_ID,
      params: {},
      imageRoles: { ig: "reference" },
    });

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe(
      "Shot 3 has no written prompt. Re-generate the Multishot Prompt, or write that shot.",
    );

    expect(mocks.insertGeneration).not.toHaveBeenCalled();
    expect(mocks.reserveCredits).not.toHaveBeenCalled();
    expect(mocks.triggerTask).not.toHaveBeenCalled();
  });

  it("names the FIRST uncovered shot when several are uncovered", async () => {
    const fourCuts: MultishotCut[] = [
      { id: "c1", text: "keys", seconds: 4 },
      { id: "cX", text: "added", seconds: 2 },
      { id: "c2", text: "cab", seconds: 4 },
      { id: "cY", text: "also added", seconds: 2 },
    ];
    mocks.graph = buildGraph(fourCuts, KLING_OMNI_MODEL_ID, PLAN);

    const res = await post({
      modelId: KLING_OMNI_MODEL_ID,
      params: {},
      imageRoles: { ig: "reference" },
    });

    const json = await res.json();
    expect(json.error).toContain("Shot 2");
    expect(json.error).not.toContain("Shot 4");
  });

  // An orphaned beat alone is NOT an error — renderPlan walks the cuts, so it is never rendered.
  // Asserted explicitly so a later tightening to parsePlan cannot silently start refusing it.
  it("still generates when the plan carries a beat whose cut was removed", async () => {
    const planWithOrphan: MultishotPlan = {
      ...PLAN,
      beats: [...PLAN.beats, { cutId: "c-removed", text: "a shot that no longer exists" }],
    };
    mocks.graph = buildGraph(LEGAL_KLING_CUTS, KLING_OMNI_MODEL_ID, planWithOrphan);

    const res = await post({
      modelId: KLING_OMNI_MODEL_ID,
      params: {},
      imageRoles: { ig: "reference" },
    });

    expect(res.status).toBe(202);
    expect(mocks.triggerTask).toHaveBeenCalledTimes(1);
  });
});

// A single-take video-prompt lane: vg <- vp (string prompt). No images.
function simpleGraph(): Record<string, Row[]> {
  return {
    vg: [{ nodeId: "vp", type: "video-prompt", data: {}, activeOutput: "A hand lifts keys.", versionId: "v9" }],
    vp: [],
  };
}

describe("POST video-generate — no voice at generate time (D284)", () => {
  it("ignores a voiceId in the body and never sends a voice to the task", async () => {
    mocks.graph = simpleGraph();
    const res = await post({ modelId: GEMINI_OMNI_MODEL_ID, params: {}, voiceId: "v1" });
    expect(res.status).toBe(202);
    expect(mocks.triggerTask.mock.calls[0][1]).not.toHaveProperty("voice");
  });
});

// D308 — the references a request sends are chosen by selectReferences, never cut silently.
describe("POST video-generate — references within the cap (D308)", () => {
  const file = (id: string, extra: Record<string, unknown> = {}): Row => ({
    nodeId: id, type: "file", data: { fileKind: "image", fileUrl: `https://img.example/${id}.png`, ...extra },
    activeOutput: null, versionId: null,
  });
  // Kling 3.0 Omni takes 5 references. Seven images: five files, the avatar's front and its sheet.
  function graphWithImages(): Record<string, Row[]> {
    return {
      vg: [{ nodeId: "mp", type: "multishot-prompt", data: {}, activeOutput: { ...PLAN, targetModel: KLING_OMNI_MODEL_ID }, versionId: "v1" }],
      mp: [
        file("f1"), file("f2"), file("f3"), file("f4"), file("f5"),
        file("av", { presenter: true }), file("av:sheet", { presenter: "sheet" }),
        { nodeId: "ms", type: "multishot", data: { cuts: LEGAL_KLING_CUTS, targetModel: KLING_OMNI_MODEL_ID }, activeOutput: null, versionId: null },
      ],
    };
  }
  const sentUrls = () =>
    (mocks.triggerTask.mock.calls[0][1] as unknown as { referenceUrls: string[] }).referenceUrls.map((u) => u.split("/").pop());

  it("fills the slots by priority, so the avatar is never the one dropped", async () => {
    mocks.graph = graphWithImages();
    const res = await post({ modelId: KLING_OMNI_MODEL_ID, params: {}, imageRoles: {} });
    expect(res.status).toBe(202);
    // Avatar front first, then its sheet, then the files in order — sent in prompt order.
    expect(sentUrls()).toEqual(["f1.png", "f2.png", "f3.png", "av.png", "av:sheet.png"]);
  });

  it("refuses references selected beyond the cap instead of cutting them", async () => {
    mocks.graph = graphWithImages();
    const roles = Object.fromEntries(["f1", "f2", "f3", "f4", "f5", "av"].map((id) => [id, "reference"]));
    const res = await post({ modelId: KLING_OMNI_MODEL_ID, params: {}, imageRoles: roles });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Kling 3.0 Omni takes 5 references; 6 are selected. Turn some off in Video Gen.");
    expect(mocks.insertGeneration).not.toHaveBeenCalled();
  });

  it("never sends an image turned off", async () => {
    mocks.graph = graphWithImages();
    const res = await post({ modelId: KLING_OMNI_MODEL_ID, params: {}, imageRoles: { av: "off" } });
    expect(res.status).toBe(202);
    expect(sentUrls()).not.toContain("av.png");
  });
});

// D443/D445 — each sent image is labelled, and no model is left without the no-text guard.
describe("POST video-generate — reference roles and the no-text line", () => {
  const omniCuts: MultishotCut[] = [
    { id: "c1", text: "keys", seconds: 3 },
    { id: "c2", text: "cab", seconds: 5 },
  ];
  const payload = () =>
    mocks.triggerTask.mock.calls[0][1] as unknown as { prompt: string; referenceUrls: string[] };

  it("tells Omni what each sent image is, ahead of the ladder", async () => {
    mocks.graph = buildGraph(omniCuts, GEMINI_OMNI_MODEL_ID, {
      ...PLAN,
      refRoles: [{ id: "ig", role: "product", name: "pouch" }],
    });
    const res = await post({ modelId: GEMINI_OMNI_MODEL_ID, params: {}, imageRoles: { ig: "reference" } });
    expect(res.status).toBe(202);
    expect(payload().prompt.startsWith("Reference roles: <IMAGE_REF_0> is the product (pouch)")).toBe(true);
    // Recorded as sent, so the version history shows the line too.
    expect((mocks.insertGeneration.mock.calls[0] as unknown as [{ inputsSnapshot: { prompt: string } }])[0].inputsSnapshot.prompt)
      .toContain("Reference roles:");
  });

  // D450 — a script's Product node wired into the Multishot reaches the request, labelled by the script.
  it("sends a product wired into the clip's multishot, ranked and labelled", async () => {
    mocks.graph = buildGraph(omniCuts, GEMINI_OMNI_MODEL_ID, PLAN);
    mocks.graph.ms = [{
      nodeId: "pouch", type: "product", activeOutput: null, versionId: null,
      data: { scriptId: "s", productId: "pouch", name: "Brandname pouch", images: [{ url: "https://img.example/pouch.png", source: "upload" }] },
    }];
    const res = await post({ modelId: GEMINI_OMNI_MODEL_ID, params: {}, imageRoles: {} });
    expect(res.status).toBe(202);
    expect(payload().referenceUrls).toContain("https://img.example/pouch.png");
    expect(payload().prompt).toContain("is the product (Brandname pouch): keep it exactly as pictured");
    expect(payload().prompt).toMatch(/<IMAGE_REF_\d> is the product/);
  });

  it("puts the no-text line ahead of Kling's triples", async () => {
    mocks.graph = buildGraph(LEGAL_KLING_CUTS, KLING_OMNI_MODEL_ID, {
      ...PLAN,
      refRoles: [{ id: "ig", role: "product", name: "pouch" }],
    });
    const res = await post({ modelId: KLING_OMNI_MODEL_ID, params: {}, imageRoles: { ig: "reference" } });
    expect(res.status).toBe(202);
    const prompt = payload().prompt;
    expect(prompt.indexOf("No on-screen text.")).toBeGreaterThan(-1);
    expect(prompt.indexOf("No on-screen text.")).toBeLessThan(prompt.indexOf("shot 1, "));
    expect(prompt).toContain("@image_1 is the product (pouch)");
  });

  // The plan passed Kling's 3072 ceiling on its own; the added lines must not tip it over.
  it("drops the roles line rather than push Kling over its whole-prompt ceiling", async () => {
    const long = (n: number) => "x".repeat(n);
    // Six full shots, no look, and a long roles line: D484 counts the look and a short rules line
    // against every shot's 512, so the whole prompt nears 3072 through many shots plus the roles.
    const sixCuts: MultishotCut[] = Array.from({ length: 6 }, (_, i) => ({ id: `c${i + 1}`, text: "", seconds: 2 }));
    mocks.graph = buildGraph(sixCuts, KLING_OMNI_MODEL_ID, {
      ...PLAN,
      look: "",
      beats: sixCuts.map((c) => ({ cutId: c.id, text: long(380) })),
      refRoles: [{ id: "ig", role: "product", name: long(700) }],
    });
    const res = await post({ modelId: KLING_OMNI_MODEL_ID, params: {}, imageRoles: { ig: "reference" } });
    expect(res.status).toBe(202);
    expect(payload().prompt.length).toBeLessThanOrEqual(3072);
    expect(payload().prompt).not.toContain("Reference roles:");
  });
});

// D390 — a clip in the Editor's reel can't generate, whoever asks.
describe("the Editor's generation lock", () => {
  it("refuses with the reason and records nothing", async () => {
    editorLock.value = "editor";
    try {
      const res = await post({ params: {} });
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: "This clip is in the Editor's reel. Disconnect it from the Editor to generate." });
      expect(mocks.insertGeneration).not.toHaveBeenCalled();
      expect(mocks.triggerTask).not.toHaveBeenCalled();
    } finally {
      editorLock.value = null;
    }
  });
});

// D571 — a new run is reserved with the credit settings live now, not an older row.
describe("POST video-generate — credit settings live now (D571)", () => {
  it("reserves with the row that started an hour ago, not yesterday's", async () => {
    const { seededModelCatalog, withCreditSettings } = await import("@/lib/ai-models/test-catalog");
    const { creditsFromUsd } = await import("@/lib/credits/units");
    const { videoEstimateUsd } = await import("@/lib/ai-models/video-price");
    const { isVideoAudioEnabled, asResolutionString } = await import("@/lib/video-gen/cost");
    const hour = 3_600_000;
    const OLD = { marginPercent: 0, roundStep: 5 } as const;
    const NEW = { marginPercent: 10, roundStep: 1 } as const;
    cat.value = withCreditSettings(seededModelCatalog(), [
      { effectiveFrom: new Date(Date.now() - 24 * hour).toISOString(), ...OLD },
      { effectiveFrom: new Date(Date.now() - hour).toISOString(), ...NEW },
    ]);
    mocks.graph = buildGraph(
      [{ id: "c1", text: "keys", seconds: 3 }, { id: "c2", text: "cab", seconds: 5 }],
      GEMINI_OMNI_MODEL_ID,
      PLAN,
    );

    const res = await post({ modelId: GEMINI_OMNI_MODEL_ID, params: { duration: 5 }, imageRoles: { ig: "reference" } });

    expect(res.status).toBe(202);
    const snap = (mocks.insertGeneration.mock.calls[0] as unknown as [{ paramsSnapshot: Record<string, unknown> }])[0].paramsSnapshot;
    const usd = videoEstimateUsd(seededPrice(GEMINI_OMNI_MODEL_ID), {
      durationSeconds: Number(snap.seconds ?? snap.duration ?? 0),
      audioEnabled: isVideoAudioEnabled(snap.audio),
      resolution: asResolutionString(snap.resolution),
      images: 1,
    })!;
    expect(creditsFromUsd(usd, NEW)).not.toBe(creditsFromUsd(usd, OLD));
    expect(mocks.reserveCredits).toHaveBeenCalledWith("org-1", "gen-1", creditsFromUsd(usd, NEW));
  });
});

// D687, D688 — a plan with lines: refused when the script's lines changed; a silent shot's avoid words.
describe("POST video-generate — lines in their shots (D687, D688)", () => {
  const spoken = (text: string): MultishotPlan => ({
    ...PLAN,
    lines: [{ id: "L1", castId: null, speaker: "narrator", narrator: true, text, delivery: "", language: "" }],
    beats: [
      { cutId: "c1", text: "Tight on a hand lifting keys.", people: null, speech: [{ lineId: "L1", to: "nobody", onScreen: false, delivery: "", gesture: "", listeners: [], runsInto: null }] },
      { cutId: "c2", text: "A cab door swings open." },
    ],
  });
  const withLines = (plan: MultishotPlan, now: string) => {
    const graph = buildGraph(LEGAL_KLING_CUTS, KLING_OMNI_MODEL_ID, plan);
    graph.mp[1] = { ...graph.mp[1], data: { ...graph.mp[1].data, sequenceVoiceover: [{ text: now, speaker: "narrator" }] } };
    return graph;
  };

  it("refuses a plan written for other words than the script has now, before anything is recorded", async () => {
    mocks.graph = withLines(spoken("Sale today."), "Sale ends today.");
    const res = await post({ modelId: KLING_OMNI_MODEL_ID, params: {}, imageRoles: { ig: "reference" } });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("The lines changed in the script. Write the prompt again.");
    expect(mocks.insertGeneration).not.toHaveBeenCalled();
  });

  it("sends a silent shot with its avoid words in the model's negative field", async () => {
    mocks.graph = withLines(spoken("Sale today."), "Sale today.");
    const res = await post({ modelId: KLING_OMNI_MODEL_ID, params: { negative_prompt: "blurry" }, imageRoles: { ig: "reference" } });
    if (res.status !== 202) throw new Error(JSON.stringify(await res.json()));
    const [, payload] = mocks.triggerTask.mock.calls[0] as unknown as [string, { prompt: string; params: Record<string, unknown> }];
    // Kling's 512-character shots get the short form.
    expect(payload.prompt).toContain("Silent shot: nobody on screen talks or mouths words");
    expect(payload.prompt).toContain('reads: "Sale today."');
    expect(payload.prompt).not.toContain("Spoken over the whole sequence");
    expect(String(payload.params.negative_prompt)).toContain("blurry");
    expect(String(payload.params.negative_prompt)).toContain("lip sync, mouthing words");
  });
});
