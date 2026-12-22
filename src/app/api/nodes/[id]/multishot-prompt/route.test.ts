import { describe, it, expect, vi, beforeEach } from "vitest";
import type { MultishotPlan } from "@/lib/nodes/multishot-plan";
import { beatSchemaFor, planSchemaForCuts } from "@/prompts/multishot-prompt-generate";
import { KLING_OMNI_MODEL_ID, GEMINI_OMNI_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";

vi.mock("server-only", () => ({}));

const CUTS = [
  { id: "c1", text: "keys", seconds: 2 },
  { id: "c2", text: "cab", seconds: 2 },
];
const PLAN: MultishotPlan = {
  version: 1,
  look: "Warm low sun from camera-left.",
  beats: [
    { cutId: "c1", text: "Tight on a hand lifting keys." },
    { cutId: "c2", text: "A cab door swings open." },
  ],
};

// withNode hands the handler (nodeId, node, caller, clientId, orgId) once auth has passed.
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
    ) => fn("node-1", {}, { userId: "u1", email: "u@x.com" }, "client-1", "org-1"),
  };
});

vi.mock("@/lib/nodes/resolve-inputs", () => ({
  resolveMultishotPromptInputs: vi.fn(async () => ({
    clientContext: "",
    kbVersionId: null,
    slices: [],
    upstream: [],
    cuts: CUTS,
    targetModel: undefined,
    scriptNotes: "",
    story: { purpose: "", before: [], onScreen: {} },
  })),
  buildMultishotUserTurn: vi.fn(() => "USER TURN"),
}));

vi.mock("@/lib/db/versions", () => ({ insertVersion: vi.fn(async () => ({ id: "v1" })) }));

vi.mock("@/lib/nodes/mentions/run", async () => {
  const actual = await vi.importActual<typeof import("@/lib/nodes/mentions/run")>("@/lib/nodes/mentions/run");
  const { buildRoster } = await vi.importActual<typeof import("@/lib/nodes/mentions/roster")>("@/lib/nodes/mentions/roster");
  return {
    ...actual,
    rosterFor: vi.fn(async () => buildRoster([{ id: "a1", url: "u1", source: "avatar", name: "Ananya" }], new Map())),
  };
});

// runPromptGeneration owns reserve -> call -> settle -> version. The tests care about what the
// route hands it, so it runs `call()` and reports back.
const runPromptGeneration = vi.fn(
  async (args: { call: () => Promise<{ output: unknown; usage?: unknown }>; paramsUsed: Record<string, unknown> }) => {
    const { output, usage } = await args.call();
    return { output, usage, versionId: "v1" };
  },
);
vi.mock("@/lib/api/prompt-run", () => ({
  runPromptGeneration: (a: never) => runPromptGeneration(a),
  CreditLimitError: class extends Error {},
}));

// D687 — the speakers' look and voice, as the script or the portrait call would give them.
vi.mock("@/lib/dialogue/portraits", () => ({
  castPortraits: vi.fn(async () => new Map([["ananya", { look: "red saree", voice: "woman, 30s, Tamil accent" }]])),
}));

const create = vi.fn();
vi.mock("@/lib/openai/server", () => ({ createOpenAI: () => ({ chat: { completions: { create } } }) }));

import { POST } from "./route";
import { MULTISHOT_KLING_PROMPT_ID } from "@/prompts/multishot-prompt-kling";
import { resolveMultishotPromptInputs, buildMultishotUserTurn } from "@/lib/nodes/resolve-inputs";

const post = (body: unknown) =>
  POST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: "node-1" }),
  });

const returns = (obj: unknown) =>
  create.mockResolvedValue({ choices: [{ message: { content: JSON.stringify(obj) } }], usage: null });

// messages[1].content goes through buildUserContent — a plain string when there are no vision
// attachments (always true here, since resolveMultishotPromptInputs is mocked with upstream: []),
// but asserting against the actual shape rather than assuming it keeps this honest if that mock
// ever grows an image.
function userText(call: { messages: Array<{ role: string; content: unknown }> }): string {
  const content = call.messages[1].content;
  if (typeof content === "string") return content;
  return (content as Array<{ type: string; text?: string }>)
    .filter((p) => p.type === "text")
    .map((p) => p.text ?? "")
    .join("\n");
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST multishot-prompt — refine scopes", () => {
  it("400s a cut refine with no cutId", async () => {
    const res = await post({ scope: "cut", plan: PLAN });
    expect(res.status).toBe(400);
  });

  it("400s a cut refine naming a shot that is not on the node", async () => {
    const res = await post({ scope: "cut", cutId: "nope", plan: PLAN });
    expect(res.status).toBe(400);
  });

  it("400s a scoped refine with no plan to refine", async () => {
    const res = await post({ scope: "cut", cutId: "c1" });
    expect(res.status).toBe(400);
  });

  it("400s a note over the cap", async () => {
    const res = await post({ scope: "cut", cutId: "c1", plan: PLAN, note: "x".repeat(2001) });
    expect(res.status).toBe(400);
  });

  // The narrow schema plus the server-side merge: the model returns ONE beat's text, and the
  // beats it was never asked about come back exactly as they were sent.
  it("merges a cut refine and leaves the other beats identical", async () => {
    returns({ text: "A palm sweeps the keys off oak." });
    const res = await post({ scope: "cut", cutId: "c1", plan: PLAN, note: "tighter" });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { plan: MultishotPlan };
    expect(json.plan.beats[0].text).toBe("A palm sweeps the keys off oak.");
    expect(json.plan.beats[1].text).toBe(PLAN.beats[1].text);
    expect(json.plan.look).toBe(PLAN.look);
  });

  // D442 — the rules are the operator's: a regenerate keeps them and hands them to the writer.
  it("carries the operator's rules through a whole regenerate", async () => {
    returns({ references: [], beats: PLAN.beats });
    const res = await post({ plan: PLAN });
    const json = (await res.json()) as { plan: MultishotPlan };
    expect(json.plan.look).toBe(PLAN.look);
    expect(vi.mocked(buildMultishotUserTurn).mock.calls[0][0]).toMatchObject({ rules: PLAN.look });
  });

  // D652 — the writer's schema has no camera, so the route puts the operator's back after a whole
  // write, tells the writer which shots have one, and keeps it through a one-shot rewrite.
  it("keeps the operator's cameras through a whole regenerate and a one-shot rewrite", async () => {
    const withCamera: MultishotPlan = {
      ...PLAN,
      beats: [PLAN.beats[0], { ...PLAN.beats[1], camera: "static" }],
    };
    returns({ references: [], beats: [{ cutId: "c1", text: "New one." }, { cutId: "c2", text: "New two." }] });
    const whole = (await (await post({ plan: withCamera })).json()) as { plan: MultishotPlan; prompt: string };
    expect(whole.plan.beats.map((b) => b.camera)).toEqual([undefined, "static"]);
    expect(whole.prompt).toContain("[2-4s] Camera: a locked-off static frame with no camera movement. New two.");
    expect(vi.mocked(buildMultishotUserTurn).mock.calls[0][0]).toMatchObject({ cameras: { c2: "static" } });

    returns({ text: "Tighter two." });
    const cut = (await (await post({ scope: "cut", cutId: "c2", plan: withCamera })).json()) as { plan: MultishotPlan };
    expect(cut.plan.beats[1]).toEqual({ cutId: "c2", text: "Tighter two.", camera: "static" });
  });

  // The look-rewrite scope is gone; an old client sending it gets a plain whole write.
  it("treats a stale look scope as a whole-sequence write", async () => {
    returns({ references: [], beats: PLAN.beats });
    const res = await post({ scope: "look", plan: PLAN });
    expect(res.status).toBe(200);
    expect(runPromptGeneration.mock.calls[0][0].paramsUsed).toMatchObject({ scope: "all" });
  });

  // A version that cannot say what was asked of it is useless to the eval flywheel (D22).
  it("records the scope, the shot and the note on the version", async () => {
    returns({ text: "Rewritten." });
    await post({ scope: "cut", cutId: "c2", plan: PLAN, note: "slower" });
    expect(runPromptGeneration.mock.calls[0][0].paramsUsed).toMatchObject({
      scope: "cut",
      cutId: "c2",
      note: "slower",
    });
  });

  it("422s a merged plan that fails validation", async () => {
    returns({ text: "   " }); // empty after trim
    const res = await post({ scope: "cut", cutId: "c1", plan: PLAN });
    expect(res.status).toBe(422);
  });

  it("defaults to a full generate when no scope is given", async () => {
    returns({ references: [], beats: PLAN.beats });
    const res = await post({ instruction: "punchy" });
    expect(res.status).toBe(200);
    expect(runPromptGeneration.mock.calls[0][0].paramsUsed).toMatchObject({ scope: "all" });
    const json = (await res.json()) as { plan: MultishotPlan };
    // D236 — a whole-sequence generate STAMPS the writer's model onto the plan it returns, so the
    // response is the model's plan plus that one field. Everything downstream (renderPlan's
    // format, refsCitedIn's dialect, video-generate's model guard) reads the stamp instead of the
    // Multishot node's current `targetModel`, which the operator can flip at any time.
    // D442 — and no plan was sent, so there are no rules to carry: the look is empty.
    expect(json.plan).toEqual({ ...PLAN, look: "", targetModel: GEMINI_OMNI_MODEL_ID });
  });

  // Nothing previously inspected what the route actually sent the model — which is why the
  // Critical (scope "all" silently dropping the operator's note) shipped through per-task review.
  describe("what gets sent to the model", () => {
    it("sends the beat schema for a cut refine", async () => {
      returns({ text: "Rewritten." });
      await post({ scope: "cut", cutId: "c1", plan: PLAN, note: "tighter" });
      expect(create.mock.calls[0][0].response_format.json_schema.schema).toEqual(beatSchemaFor(["ananya"]));
    });

    // The plan schema, narrowed to THIS node's cut ids. The intermittent "The writer referenced a
    // shot that isn't in this node." 422 was the writer mis-transcribing a 36-character UUID it had
    // been asked to echo by instruction alone; with `enum`, strict structured outputs constrain
    // decoding, so the model selects an id and a foreign one is unrepresentable. Asserted on the
    // REQUEST, because a guarantee that lives anywhere else is a guarantee the model never got.
    it("sends a full plan schema whose cutId is enum-constrained to the node's shots", async () => {
      returns(PLAN);
      await post({ scope: "all", note: "punchier" });
      const schema = create.mock.calls[0][0].response_format.json_schema.schema;
      expect(schema).toEqual(planSchemaForCuts(CUTS.map((c) => c.id), ["ananya"]));
      expect(schema.properties.beats.items.properties.cutId.enum).toEqual(["c1", "c2"]);
    });

    // Regression test for the Critical: refineInstruction used to return "" unconditionally for
    // scope "all", so the header's whole-sequence note was validated, capped and recorded on the
    // version row, but never put in front of the model — it billed a plain regenerate while the
    // version claimed a steer was applied. Asserted for all three scopes so no scope can regress
    // the same way silently again.
    it("puts the note in the user content on a cut refine", async () => {
      returns({ text: "Rewritten." });
      await post({ scope: "cut", cutId: "c1", plan: PLAN, note: "make it tighter" });
      expect(userText(create.mock.calls[0][0])).toContain("make it tighter");
    });

    it("puts the note in the user content on a full generate", async () => {
      returns(PLAN);
      await post({ scope: "all", note: "punchier overall" });
      expect(userText(create.mock.calls[0][0])).toContain("punchier overall");
    });
  });
});

// D236 — which writer a Multishot node's target model gets, and that the choice is recorded on
// the version row. The plan schema itself does not vary (D238), so these only check the system
// prompt sent and the promptId recorded, not the shape of the returned plan.
describe("POST multishot-prompt — per-model writer routing", () => {
  it("writes with Kling's prompt when the Multishot node targets Kling", async () => {
    vi.mocked(resolveMultishotPromptInputs).mockResolvedValueOnce({
      clientContext: "",
      kbVersionId: null,
      slices: [],
      upstream: [],
      cuts: CUTS,
      scriptNotes: "",
      story: { purpose: "", before: [], onScreen: {} },
      targetModel: KLING_OMNI_MODEL_ID,
    });
    returns(PLAN);
    const res = await post({ instruction: "punchy" });
    expect(res.status).toBe(200);
    const systemSent = create.mock.calls[0][0].messages[0].content;
    expect(systemSent).toContain("Kling 3.0 Omni");
    expect(systemSent).toContain("under 512 characters");
  });

  // D236 — the third writer, keyed on the same capability id as the other two branches.
  it("writes with Seedance's prompt when the Multishot node targets Seedance", async () => {
    vi.mocked(resolveMultishotPromptInputs).mockResolvedValueOnce({
      clientContext: "",
      kbVersionId: null,
      slices: [],
      upstream: [],
      cuts: CUTS,
      scriptNotes: "",
      story: { purpose: "", before: [], onScreen: {} },
      targetModel: SEEDANCE_MODEL_ID,
    });
    returns(PLAN);
    const res = await post({ instruction: "punchy" });
    expect(res.status).toBe(200);
    const systemSent = create.mock.calls[0][0].messages[0].content;
    expect(systemSent).toContain("Seedance");
    expect(systemSent).not.toContain("512 CHARACTERS");
  });

  it("writes with Omni's prompt when targetModel is absent", async () => {
    returns(PLAN);
    const res = await post({ instruction: "punchy" });
    expect(res.status).toBe(200);
    const systemSent = create.mock.calls[0][0].messages[0].content;
    expect(systemSent).not.toContain("Kling 3.0 Omni");
  });

  it("records which model the plan was written for", async () => {
    vi.mocked(resolveMultishotPromptInputs).mockResolvedValueOnce({
      clientContext: "",
      kbVersionId: null,
      slices: [],
      upstream: [],
      cuts: CUTS,
      scriptNotes: "",
      story: { purpose: "", before: [], onScreen: {} },
      targetModel: KLING_OMNI_MODEL_ID,
    });
    returns(PLAN);
    await post({ instruction: "punchy" });
    expect(runPromptGeneration.mock.calls[0][0].paramsUsed).toMatchObject({
      promptId: MULTISHOT_KLING_PROMPT_ID,
      targetModel: KLING_OMNI_MODEL_ID,
    });
  });

  // D236 — the version row already recorded the model (the test above), but the PLAN did not, and
  // the plan is what every downstream hop actually reads. A version row nobody consults at
  // generate time is provenance, not a contract.
  it("stamps the writer's model onto the plan that becomes the version's output", async () => {
    vi.mocked(resolveMultishotPromptInputs).mockResolvedValueOnce({
      clientContext: "",
      kbVersionId: null,
      slices: [],
      upstream: [],
      cuts: CUTS,
      scriptNotes: "",
      story: { purpose: "", before: [], onScreen: {} },
      targetModel: KLING_OMNI_MODEL_ID,
    });
    returns(PLAN);
    const res = await post({ instruction: "punchy" });
    const json = (await res.json()) as { plan: MultishotPlan; prompt: string };
    expect(json.plan.targetModel).toBe(KLING_OMNI_MODEL_ID);
    // And the returned preview is rendered against that stamp — Kling's triples, not Omni's ladder.
    expect(json.prompt).toContain("shot 1, ");
  });

  // A narrow refine rewrites ONE fragment and leaves every other beat as the original writer left
  // it, so it must NOT restamp: doing so would relabel a plan that is still mostly the other
  // model's, which is the silent reinterpretation the stamp exists to prevent. D239's way out of a
  // mismatch is a regenerate — and a regenerate is scope "all".
  it("does not restamp on a narrow refine — the original stamp survives", async () => {
    vi.mocked(resolveMultishotPromptInputs).mockResolvedValueOnce({
      clientContext: "",
      kbVersionId: null,
      slices: [],
      upstream: [],
      cuts: CUTS,
      scriptNotes: "",
      story: { purpose: "", before: [], onScreen: {} },
      // The node has since been switched to Kling…
      targetModel: KLING_OMNI_MODEL_ID,
    });
    returns({ text: "A palm sweeps the keys off oak." });
    // …but this plan was written by Omni's writer.
    const omniPlan: MultishotPlan = { ...PLAN, targetModel: GEMINI_OMNI_MODEL_ID };
    const res = await post({ scope: "cut", cutId: "c1", plan: omniPlan });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { plan: MultishotPlan; prompt: string };
    expect(json.plan.look).toBe(PLAN.look);
    expect(json.plan.targetModel).toBe(GEMINI_OMNI_MODEL_ID);
    expect(json.prompt).toContain("[0-");
    expect(json.prompt).not.toContain("shot 1, ");
  });
});

// D262 — the look may only be written from stated direction, and the script's production notes
// are where a script states it. The route must hand them to the writer's turn.
describe("POST multishot-prompt — script production notes", () => {
  it("passes the script's production notes into the writer's turn", async () => {
    vi.mocked(resolveMultishotPromptInputs).mockResolvedValueOnce({
      clientContext: "",
      kbVersionId: null,
      slices: [],
      upstream: [],
      cuts: CUTS,
      scriptNotes: "Golden hour. Desaturated grade.",
      story: { purpose: "", before: [], onScreen: {} },
      targetModel: undefined,
    });
    returns(PLAN);
    const res = await post({ instruction: "" });
    expect(res.status).toBe(200);
    expect(vi.mocked(buildMultishotUserTurn)).toHaveBeenLastCalledWith(
      expect.objectContaining({ scriptNotes: "Golden hour. Desaturated grade." }),
    );
  });
});

// D267 (Task 5) — the writer's per-cut character hint must agree with the model THIS write is
// for: the node's current target on a whole-sequence write (D236), so a Kling generation is warned
// about its own 512-character ceiling rather than Omni's "no limit stated".
describe("POST multishot-prompt — voiceover character budget", () => {
  it("passes the target model's own per-cut ceiling to the writer's turn", async () => {
    vi.mocked(resolveMultishotPromptInputs).mockResolvedValueOnce({
      clientContext: "",
      kbVersionId: null,
      slices: [],
      upstream: [],
      cuts: CUTS,
      scriptNotes: "",
      story: { purpose: "", before: [], onScreen: {} },
      targetModel: KLING_OMNI_MODEL_ID,
    });
    returns(PLAN);
    const res = await post({ instruction: "" });
    expect(res.status).toBe(200);
    expect(vi.mocked(buildMultishotUserTurn)).toHaveBeenLastCalledWith(
      expect.objectContaining({ maxCutChars: 512 }),
    );
  });

  it("passes null when the target model states no per-cut ceiling", async () => {
    returns(PLAN);
    const res = await post({ instruction: "" });
    expect(res.status).toBe(200);
    expect(vi.mocked(buildMultishotUserTurn)).toHaveBeenLastCalledWith(
      expect.objectContaining({ maxCutChars: null }),
    );
  });
});

// BUG-010 — a citation the writer returns as a position is stored as the image's id, and the
// preview prompt is rendered back to the model's positions over the images connected now.
describe("POST multishot-prompt — reference binding", () => {
  const imageUpstream = {
    nodeId: "img-a",
    versionId: null,
    label: "File",
    type: "file",
    text: "",
    fileKind: "image",
    fileUrl: "https://x/a.png",
    name: "A.png",
  };

  it("stores a returned citation as an image id, not a position", async () => {
    vi.mocked(resolveMultishotPromptInputs).mockResolvedValueOnce({
      clientContext: "",
      kbVersionId: null,
      slices: [],
      upstream: [imageUpstream],
      cuts: CUTS,
      targetModel: undefined,
      scriptNotes: "",
      story: { purpose: "", before: [], onScreen: {} },
    });
    returns({
      ...PLAN,
      beats: PLAN.beats.map((b, i) => (i === 0 ? { ...b, text: "the jar <IMAGE_REF_0>" } : b)),
    });
    const res = await post({});
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.plan.beats[0].text).toBe("the jar @[File: A.png](img-a)");
    expect(json.prompt).toContain("<IMAGE_REF_0>");
    expect(json.prompt).not.toContain("@[");
  });

  it("sends the writer positions, never stored ids, when refining", async () => {
    vi.mocked(resolveMultishotPromptInputs).mockResolvedValueOnce({
      clientContext: "",
      kbVersionId: null,
      slices: [],
      upstream: [imageUpstream],
      cuts: CUTS,
      targetModel: undefined,
      scriptNotes: "",
      story: { purpose: "", before: [], onScreen: {} },
    });
    returns({ text: "Rewritten." });
    const stored: MultishotPlan = {
      ...PLAN,
      targetModel: GEMINI_OMNI_MODEL_ID,
      beats: [{ cutId: "c1", text: "the jar @[File: A.png](img-a)" }, PLAN.beats[1]],
    };
    const res = await post({ scope: "cut", cutId: "c2", plan: stored, note: "flatter" });
    expect(res.status).toBe(200);
    const sent = userText(create.mock.calls[0][0]);
    // D619 — the writer reads the plan without chips and re-links what it names. A chip that stands
    // alone (not after its own words) is written as its name, so the sentence keeps its noun.
    expect(sent).not.toContain("@[File: A.png]");
    expect(sent).toContain('"text": "the jar A.png"');
    // …and the merged plan comes back stored by id again.
    const json = await res.json();
    expect(json.plan.beats[0].text).toBe("the jar @[File: A.png](img-a)");
  });

  // D443 — the writer's reading becomes the plan's reference roles, keyed by image id.
  it("keeps the writer's reading of each image as the plan's reference roles", async () => {
    vi.mocked(resolveMultishotPromptInputs).mockResolvedValueOnce({
      clientContext: "",
      kbVersionId: null,
      slices: [],
      upstream: [imageUpstream],
      cuts: CUTS,
      targetModel: undefined,
      scriptNotes: "",
      story: { purpose: "", before: [], onScreen: {} },
    });
    returns({
      references: [
        { image: 1, role: "product", name: "jar", contents: "a jar" },
        { image: 2, role: "location", name: "kitchen", contents: "no such image" },
      ],
      beats: PLAN.beats,
    });
    const res = await post({});
    expect(res.status).toBe(200);
    const json = (await res.json()) as { plan: MultishotPlan };
    expect(json.plan.refRoles).toEqual([{ id: "img-a", role: "product", name: "jar" }]);
  });

  it("keeps the existing reference roles through a one-shot rewrite", async () => {
    vi.mocked(resolveMultishotPromptInputs).mockResolvedValueOnce({
      clientContext: "",
      kbVersionId: null,
      slices: [],
      upstream: [imageUpstream],
      cuts: CUTS,
      targetModel: undefined,
      scriptNotes: "",
      story: { purpose: "", before: [], onScreen: {} },
    });
    returns({ references: [], text: "Rewritten." });
    const withRoles: MultishotPlan = {
      ...PLAN,
      targetModel: GEMINI_OMNI_MODEL_ID,
      refRoles: [{ id: "img-a", role: "product", name: "jar" }],
    };
    const res = await post({ scope: "cut", cutId: "c1", plan: withRoles });
    const json = (await res.json()) as { plan: MultishotPlan };
    expect(json.plan.refRoles).toEqual(withRoles.refRoles);
  });

  // D615 — what the writer could not decide reaches the operator with the plan.
  it("stores the writer's notes from a whole write", async () => {
    returns({ references: [], beats: PLAN.beats, notes: [" Shot 2 could be either car. ", ""] });
    const res = await post({});
    expect(res.status).toBe(200);
    const json = (await res.json()) as { plan: MultishotPlan };
    expect(json.plan.writerNotes).toEqual(["Shot 2 could be either car."]);
  });

  it("stores no notes when the writer returns none", async () => {
    returns({ references: [], beats: PLAN.beats, notes: [] });
    const res = await post({});
    const json = (await res.json()) as { plan: MultishotPlan };
    expect("writerNotes" in json.plan).toBe(false);
  });

  it("keeps the writer's notes through a one-shot rewrite", async () => {
    returns({ references: [], text: "Rewritten." });
    const withNotes: MultishotPlan = { ...PLAN, targetModel: GEMINI_OMNI_MODEL_ID, writerNotes: ["Shot 2 is short."] };
    const res = await post({ scope: "cut", cutId: "c1", plan: withNotes });
    const json = (await res.json()) as { plan: MultishotPlan };
    expect(json.plan.writerNotes).toEqual(["Shot 2 is short."]);
  });
});

describe("POST multishot-prompt — Direction references (D281)", () => {
  const IMAGE = {
    nodeId: "img-1",
    versionId: null,
    label: "File",
    name: "turnaround.png",
    type: "file",
    text: "",
    fileKind: "image",
    fileUrl: "https://cdn/turnaround.png",
  };

  function withImage() {
    vi.mocked(resolveMultishotPromptInputs).mockResolvedValueOnce({
      clientContext: "",
      kbVersionId: null,
      slices: [],
      upstream: [IMAGE],
      cuts: CUTS,
      targetModel: undefined,
      scriptNotes: "",
      story: { purpose: "", before: [], onScreen: {} },
    } as never);
  }

  it("hands the writer the Direction with image chips resolved to numbered references", async () => {
    withImage();
    returns(PLAN);
    await post({ instruction: "@[File: turnaround.png](img-1) is the character, identity only" });
    expect(vi.mocked(buildMultishotUserTurn).mock.calls[0][0].instruction).toBe(
      "reference image 1 (turnaround.png) is the character, identity only",
    );
  });

  it("records the RAW instruction on the version, not the resolved one", async () => {
    withImage();
    returns(PLAN);
    const raw = "@[File: turnaround.png](img-1) identity only";
    await post({ instruction: raw });
    expect(runPromptGeneration.mock.calls[0][0].paramsUsed).toMatchObject({ instruction: raw });
  });

  it("labels each attached image with its reference number", async () => {
    withImage();
    returns(PLAN);
    await post({ instruction: "" });
    const content = create.mock.calls[0][0].messages[1].content as Array<{ type: string; text?: string }>;
    expect(content[1]).toEqual({ type: "text", text: "Reference image 1 · ref: ananya · person · Ananya (avatar)" });
    expect(content[2].type).toBe("image_url");
  });
});

describe("POST multishot-prompt - no price row (D558)", () => {
  it("409s with the no-price message when the run is refused for it", async () => {
    const { NoPriceError, NO_PRICE_MESSAGE } = await import("@/lib/ai-models/run-price");
    runPromptGeneration.mockRejectedValueOnce(new NoPriceError(NO_PRICE_MESSAGE));
    const res = await post({ scope: "all" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(NO_PRICE_MESSAGE);
  });
});

describe("D619 mentions", () => {
  const reply = (beats: unknown) => ({ choices: [{ message: { content: JSON.stringify({ references: [], beats, notes: [] }) } }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } });

  it("places a chip after a checked phrase and holds mentions to the attached handles", async () => {
    create.mockResolvedValueOnce(reply([
      { cutId: "c1", text: "Ananya lifts the keys.", mentions: [{ ref: "ananya", phrase: "Ananya" }] },
      { cutId: "c2", text: "A cab door swings open.", mentions: [] },
    ]));
    const res = await post({ scope: "all" });
    expect(res.status).toBe(200);
    const sent = create.mock.calls.at(-1)![0];
    expect(sent.response_format.json_schema.schema.properties.beats.items.properties.mentions.items.properties.ref.enum).toEqual(["ananya"]);
    const output = (await runPromptGeneration.mock.results.at(-1)!.value).output;
    expect(output.beats[0].text).toBe("Ananya @[Avatar: Ananya](a1) lifts the keys.");
  });

  it("returns the card names it used, so the canvas can show them (D620)", async () => {
    const { rosterFor } = await import("@/lib/nodes/mentions/run");
    const { buildRoster } = await vi.importActual<typeof import("@/lib/nodes/mentions/roster")>("@/lib/nodes/mentions/roster");
    vi.mocked(rosterFor).mockResolvedValueOnce(buildRoster([
      { id: "a1", url: "u1", source: "avatar", name: "Ananya" },
      { id: "c9", url: "u9", source: "generated", name: null },
    ], new Map([["u9", { kind: "scene" as const, name: "Kitchen walk", about: "x" }]])));
    create.mockResolvedValueOnce(reply([
      { cutId: "c1", text: "Ananya lifts the keys.", mentions: [] },
      { cutId: "c2", text: "A cab door swings open.", mentions: [] },
    ]));
    const res = await post({ scope: "all" });
    expect((await res.json()).pictureNames).toEqual({ u9: { kind: "scene", name: "Kitchen walk" } });
  });

  it("sums both replies' tokens and calls the writer exactly twice on a retry", async () => {
    const bad = [
      { cutId: "c1", text: "She lifts the keys.", mentions: [{ ref: "ananya", phrase: "She" }] },
      { cutId: "c2", text: "A cab door swings open.", mentions: [] },
    ];
    create.mockResolvedValueOnce(reply(bad)).mockResolvedValueOnce(reply(bad));
    await post({ scope: "all" });
    expect(create).toHaveBeenCalledTimes(2);
    const { usage } = await runPromptGeneration.mock.results.at(-1)!.value as { usage: unknown };
    expect(usage).toMatchObject({ prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 });
  });

  it("keeps the first answer when the retry call fails", async () => {
    const bad = [
      { cutId: "c1", text: "She lifts the keys.", mentions: [{ ref: "ananya", phrase: "She" }] },
      { cutId: "c2", text: "A cab door swings open.", mentions: [] },
    ];
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    create.mockResolvedValueOnce(reply(bad)).mockRejectedValueOnce(new Error("boom"));
    const res = await post({ scope: "all" });
    expect(res.status).toBe(200);
    expect(create).toHaveBeenCalledTimes(2);
    const { output, usage } = await runPromptGeneration.mock.results.at(-1)!.value as { output: any; usage: unknown };
    expect(output.beats[0].text).toBe("She lifts the keys.");
    expect(output.writerNotes).toContain("Shot 1: “She” could not be linked to a picture.");
    expect(usage).toMatchObject({ prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 });
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it("keeps the first answer when the retry reply is not JSON", async () => {
    const bad = [
      { cutId: "c1", text: "She lifts the keys.", mentions: [{ ref: "ananya", phrase: "She" }] },
      { cutId: "c2", text: "A cab door swings open.", mentions: [] },
    ];
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    create.mockResolvedValueOnce(reply(bad)).mockResolvedValueOnce({ choices: [{ message: { content: "not json" } }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } });
    const res = await post({ scope: "all" });
    expect(res.status).toBe(200);
    const { output, usage } = await runPromptGeneration.mock.results.at(-1)!.value as { output: any; usage: unknown };
    expect(output.beats[0].text).toBe("She lifts the keys.");
    expect(usage).toMatchObject({ prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 });
    err.mockRestore();
  });

  it.each(["{}", "[]", "null"])("keeps the first answer when the retry reply parses but is not usable (%s)", async (unusable) => {
    const bad = [
      { cutId: "c1", text: "She lifts the keys.", mentions: [{ ref: "ananya", phrase: "She" }] },
      { cutId: "c2", text: "A cab door swings open.", mentions: [] },
    ];
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    create
      .mockResolvedValueOnce(reply(bad))
      .mockResolvedValueOnce({ choices: [{ message: { content: unusable } }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } });
    const res = await post({ scope: "all" });
    expect(res.status).toBe(200);
    const { output, usage } = await runPromptGeneration.mock.results.at(-1)!.value as { output: any; usage: unknown };
    expect(output.beats).toHaveLength(2);
    expect(output.beats[0].text).toBe("She lifts the keys.");
    expect(output.beats[0].text).not.toContain("@[");
    expect(output.writerNotes).toContain("Shot 1: “She” could not be linked to a picture.");
    expect(usage).toMatchObject({ prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 });
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it("records the picture labels on a failed version", async () => {
    const { insertVersion } = await import("@/lib/db/versions");
    runPromptGeneration.mockImplementationOnce(async (args: any) => {
      try { return await args.call(); } catch (e) { await args.onFailure(e); throw e; }
    });
    create.mockResolvedValueOnce({ choices: [{ message: { content: JSON.stringify({ references: [], beats: [], notes: [] }) } }], usage: null });
    const res = await post({ scope: "all" });
    expect(res.status).toBe(422);
    expect(vi.mocked(insertVersion).mock.calls.at(-1)![0].inputsUsed).toMatchObject({ imageLabels: [expect.stringContaining("ref: ananya")] });
  });

  it("retries once with the problems, then drops what still fails and notes it", async () => {
    const bad = [
      { cutId: "c1", text: "She lifts the keys.", mentions: [{ ref: "ananya", phrase: "She" }] },
      { cutId: "c2", text: "A cab door swings open.", mentions: [] },
    ];
    create.mockResolvedValueOnce(reply(bad)).mockResolvedValueOnce(reply(bad));
    await post({ scope: "all" });
    const retry = create.mock.calls.at(-1)![0];
    expect(retry.messages.at(-1).content).toContain("is a pronoun");
    const output = (await runPromptGeneration.mock.results.at(-1)!.value).output;
    expect(output.beats[0].text).toBe("She lifts the keys.");
    expect(output.writerNotes).toContain("Shot 1: “She” could not be linked to a picture.");
  });

  it("makes no second call when every mention passes", async () => {
    create.mockClear();
    create.mockResolvedValueOnce(reply([
      { cutId: "c1", text: "Ananya lifts the keys.", mentions: [{ ref: "ananya", phrase: "Ananya" }] },
      { cutId: "c2", text: "A cab door swings open.", mentions: [] },
    ]));
    await post({ scope: "all" });
    expect(create).toHaveBeenCalledTimes(1);
  });
});

// D686 — from a saved script, the writer places the lines by id; code checks, fixes and stores them.
describe("POST multishot-prompt — lines in their shots (D686)", () => {
  const ananya = {
    avatarNodeId: "a1", avatarId: "av-1", name: "Ananya", castId: "ananya", castName: "Ananya", isLead: true,
    status: "used" as const, inShot: true, chosen: false, why: { kind: "onScreen" as const, labels: ["S1"] },
    avatar: { id: "av-1", name: "Ananya", front: { url: "https://x/f.png" } } as never,
  };
  const withScript = () => vi.mocked(resolveMultishotPromptInputs).mockResolvedValueOnce({
    clientContext: "", kbVersionId: null, slices: [], upstream: [], cuts: CUTS, targetModel: undefined, scriptNotes: "",
    story: { purpose: "", before: [], onScreen: {} } as never,
    sequenceVoiceover: [{ text: "Hi there!", speaker: "Ananya" }, { text: "Sale today.", speaker: "narrator" }],
    script: {
      scriptId: "11111111-1111-4111-8111-111111111111",
      shotIndexes: [0, 1],
      people: {
        cast: [{ id: "ananya", name: "Ananya", isLead: true, manner: "", description: "Woman, 30s", avatarId: "av-1", look: "", voice: "" }],
        onScreen: [["ananya"], []],
        scriptType: null,
      },
    },
    people: [ananya] as never,
  });
  const say = (lineId: string, onScreen: boolean) => ({ lineId, to: "camera", onScreen, delivery: "", gesture: "", listeners: [] });
  const reply = (beat2Speech: unknown[]) => ({
    references: [], notes: [],
    beats: [
      { cutId: "c1", text: "Ananya waves.", mentions: [], speech: [say("L1", true)] },
      { cutId: "c2", text: "The shop front.", mentions: [], speech: beat2Speech },
    ],
  });
  const answer = (obj: unknown) => ({ choices: [{ message: { content: JSON.stringify(obj) } }], usage: null });

  it("asks against the lines and people, and stores the lines, people and each shot's speech", async () => {
    withScript();
    create.mockResolvedValue(answer(reply([say("L2", false)])));
    const res = await post({});
    expect(res.status).toBe(200);
    expect(create).toHaveBeenCalledTimes(1);
    const schema = create.mock.calls[0][0].response_format.json_schema.schema;
    const speech = schema.properties.beats.items.properties.speech;
    expect(speech.items.properties.lineId.enum).toEqual(["L1", "L2"]);
    expect(speech.items.properties.to.enum).toEqual(["ananya", "camera", "nobody"]);
    const turn = vi.mocked(buildMultishotUserTurn).mock.calls[0][0];
    expect(turn.dialogue?.lines.map((l) => [l.id, l.castId])).toEqual([["L1", "ananya"], ["L2", null]]);
    expect(turn.dialogue?.people).toEqual([{ castId: "ananya", name: "Ananya", handle: "ananya", refId: "a1", look: "red saree", voice: "woman, 30s, Tamil accent", isLead: true }]);
    const { plan, prompt } = (await res.json()) as { plan: MultishotPlan; prompt: string };
    expect(plan.lines?.map((l) => l.text)).toEqual(["Hi there!", "Sale today."]);
    expect(plan.people?.[0]).toMatchObject({ castId: "ananya", refId: "a1", look: "red saree" });
    expect(plan.beats[0]).toMatchObject({ people: ["ananya"], speech: [{ lineId: "L1", onScreen: true }] });
    expect(plan.beats[1]).toMatchObject({ people: [], speech: [{ lineId: "L2", onScreen: false }] });
    // The shots are 2 s each: too short for a line and its start and finish, and the operator is told.
    expect(plan.writerNotes).toEqual([
      "Shot 1's lines need about 3 s; the shot is 2 s. Lengthen it or move a line.",
      "Shot 2's lines need about 3 s; the shot is 2 s. Lengthen it or move a line.",
    ]);
    expect(prompt).toContain('says on camera straight to the camera: "Hi there!"');
    expect(prompt).toContain('Voiceover, off-screen: "Sale today." Nobody on screen speaks.');
    expect(prompt).not.toContain("Spoken over the whole sequence");
  });

  it("asks once more when a line is left out, and uses the fixed answer", async () => {
    withScript();
    create.mockResolvedValueOnce(answer(reply([]))).mockResolvedValueOnce(answer(reply([say("L2", false)])));
    const res = await post({});
    expect(create).toHaveBeenCalledTimes(2);
    const retry = create.mock.calls[1][0].messages.at(-1).content as string;
    expect(retry).toContain("- L2 is not placed in any shot.");
    const { plan } = (await res.json()) as { plan: MultishotPlan };
    expect(plan.beats[1].speech?.map((s) => s.lineId)).toEqual(["L2"]);
    expect(plan.writerNotes?.some((n) => n.includes("not placed"))).toBe(false);
  });

  it("places a line both answers leave out, off-screen, and says so", async () => {
    withScript();
    create.mockResolvedValue(answer(reply([])));
    const res = await post({});
    const { plan } = (await res.json()) as { plan: MultishotPlan };
    expect(plan.beats[0].speech?.map((s) => [s.lineId, s.onScreen])).toEqual([["L1", true], ["L2", false]]);
    expect(plan.writerNotes?.[0]).toBe("L2 was not placed by the writer: it is said off-screen in shot 1. Check it.");
  });

  it("keeps a whole write without a saved script on the sequence voiceover, as before", async () => {
    vi.mocked(resolveMultishotPromptInputs).mockResolvedValueOnce({
      clientContext: "", kbVersionId: null, slices: [], upstream: [], cuts: CUTS, targetModel: undefined, scriptNotes: "",
      story: { purpose: "", before: [], onScreen: {} } as never,
      sequenceVoiceover: [{ text: "Sale today.", speaker: "narrator" }],
    });
    returns(PLAN);
    const res = await post({});
    const schema = create.mock.calls[0][0].response_format.json_schema.schema;
    expect(schema.properties.beats.items.properties.speech).toBeUndefined();
    const { plan, prompt } = (await res.json()) as { plan: MultishotPlan; prompt: string };
    expect(plan.lines).toBeUndefined();
    expect(prompt).toContain("Spoken over the whole sequence");
  });
});
