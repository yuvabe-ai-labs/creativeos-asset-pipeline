import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PICTURE, PROMPT, row, SHOT, SHOT2, shotRow, snapOf } from "@/lib/canvas-copilot/__tests__/fixtures";

vi.mock("server-only", () => ({}));
// The route asks the platform to see the turn through after the answer has gone; the tests keep
// that work so they can wait for it.
const afterWork: Array<() => unknown> = [];
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: vi.fn((work: () => unknown) => { afterWork.push(work); }) }));
vi.mock("@/lib/dal", () => ({
  resolveCallerContext: vi.fn(async () => ({ userId: "u1", orgId: "org-1", email: "a@b.c" })),
  resolveOrgId: vi.fn(async () => "org-1"),
}));
vi.mock("@/lib/auth/impersonation", () => ({ resolveImpersonationState: vi.fn(async () => ({ isImpersonating: false })) }));
vi.mock("@/lib/db/impersonation-audit", () => ({ logImpersonationEvent: vi.fn() }));
vi.mock("@/lib/db/clients", () => ({ getClientById: vi.fn() }));
// withCanvas resolves canvas → client → org through the service-role client.
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "cv1", client_id: "cl1", source_script_id: null, clients: { org_id: "org-1" } }, error: null }) }) }) }),
  }),
}));
vi.mock("@/lib/db/canvas-lock", () => ({ getCanvasLockHolder: vi.fn() }));
vi.mock("@/lib/db/canvas-copilot-messages", () => ({ listCanvasMessages: vi.fn(), insertCanvasMessages: vi.fn(), insertCanvasOpeningIfEmpty: vi.fn() }));
vi.mock("@/lib/canvas-copilot/load", () => ({ loadCanvasTurnContext: vi.fn() }));
vi.mock("@/lib/journey/agent-model", () => ({ openaiAgentModel: vi.fn() }));
vi.mock("@/lib/db/copilot-traces", () => ({ insertTurnTrace: vi.fn() }));
vi.mock("@/lib/storage/gcs", () => ({ publicUrlFor: (path: string) => `https://storage.googleapis.com/bucket/${path}` }));

import { getClientById } from "@/lib/db/clients";
import { getCanvasLockHolder } from "@/lib/db/canvas-lock";
import { insertCanvasMessages, insertCanvasOpeningIfEmpty, listCanvasMessages } from "@/lib/db/canvas-copilot-messages";
import { loadCanvasTurnContext } from "@/lib/canvas-copilot/load";
import { openaiAgentModel } from "@/lib/journey/agent-model";
import { insertTurnTrace } from "@/lib/db/copilot-traces";
import type { AgentModel } from "@/lib/journey/agent";
import { CANVAS_COPILOT_MODEL } from "@/lib/canvas-copilot/constants";

const params = Promise.resolve({ cid: "cv1" });
const OURS = "https://storage.googleapis.com/bucket/clients/cl1/canvases/cv1/copilot/cup.png";
const body = (over: Record<string, unknown> = {}) => ({
  text: "warmer light, please", sessionId: "s1", openNodeId: PROMPT, selectedIds: [], mentionedIds: [],
  images: [], scriptFile: null, ...over,
});
async function send(b: unknown) {
  const { POST } = await import("./route");
  const res = await POST(new NextRequest("http://localhost/api/canvases/cv1/copilot/turn", { method: "POST", body: JSON.stringify(b) }), { params });
  const streamed = (res.headers.get("content-type") ?? "").includes("ndjson");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- event lines are read loosely in tests
  const events: Array<Record<string, any>> = streamed ? (await res.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  await Promise.all(afterWork.map((w) => w()));
  return { res, events };
}

/** The model changes the open prompt, then answers. */
const model: AgentModel = async ({ rounds }) => rounds.length === 0
  ? { text: "", calls: [{ id: "c1", name: "set_prompt", args: { node: PROMPT, text: "Golden hour light" } }] }
  : { text: "Made the light warmer.", calls: [] };

describe("POST /api/canvases/[cid]/copilot/turn", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    afterWork.length = 0;
    vi.mocked(getCanvasLockHolder).mockResolvedValue("s1");
    vi.mocked(getClientById).mockResolvedValue({ id: "cl1", slug: "acme", org_id: "org-1" } as never);
    vi.mocked(listCanvasMessages).mockResolvedValue([]);
    vi.mocked(insertCanvasOpeningIfEmpty).mockResolvedValue(true);
    vi.mocked(loadCanvasTurnContext).mockResolvedValue({
      snap: snapOf([row(PROMPT, "prompt", { title: "Hero prompt" }, "Morning light")]), kb: "Brand", script: null, avatars: "",
    });
    vi.mocked(openaiAgentModel).mockReturnValue(model);
  });

  it("refuses a session that does not hold the canvas, and stores nothing", async () => {
    vi.mocked(getCanvasLockHolder).mockResolvedValue("someone-else");
    const { res } = await send(body());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Someone else has this canvas open." });
    expect(insertCanvasMessages).not.toHaveBeenCalled();
    expect(insertCanvasOpeningIfEmpty).not.toHaveBeenCalled();
  });

  it("refuses a picture that is not under this canvas's copilot folder", async () => {
    const { res } = await send(body({ images: [{ id: PICTURE, name: "x.png", url: "https://storage.googleapis.com/bucket/clients/cl1/canvases/other/copilot/x.png" }] }));
    expect(res.status).toBe(400);
    const sneaky = await send(body({ images: [{ id: PICTURE, name: "x.png", url: "https://storage.googleapis.com/bucket/clients/cl1/canvases/cv1/copilot/../../other/x.png" }] }));
    expect(sneaky.res.status).toBe(400);
    expect(insertCanvasMessages).not.toHaveBeenCalled();
  });

  it("streams the instruction before the thread, and stores a canvas card no one has confirmed", async () => {
    const { res, events } = await send(body({ images: [{ id: PICTURE, name: "cup.png", url: OURS }] }));
    expect(res.status).toBe(200);
    const kinds = events.map((e) => e.type);
    expect(kinds).toContain("instruction");
    expect(kinds.indexOf("instruction")).toBeLessThan(kinds.indexOf("state"));
    expect(kinds[kinds.length - 1]).toBe("state");
    expect(events.find((e) => e.type === "instruction")?.instruction).toEqual({
      kind: "set_field", nodeId: PROMPT, field: "prompt.text", before: "Morning light", after: "Golden hour light",
    });

    const inserts = vi.mocked(insertCanvasMessages).mock.calls;
    // The message keeps the node it was sent with, as the message box named it (D647).
    expect(inserts[0]).toEqual(["cl1", "cv1", "u1", [{
      role: "user", content: "warmer light, please", attachments: [{ kind: "image", id: PICTURE, name: "cup.png", url: OURS }],
      card: { kind: "pointed", open: true, nodes: [{ id: PROMPT, handle: expect.stringMatching(/^PR/), label: "Hero prompt" }] },
    }]]);
    const [reply, card] = inserts[1][3];
    expect(reply).toMatchObject({ role: "assistant", content: "Made the light warmer." });
    expect(card).toEqual({
      role: "assistant", content: "",
      card: { kind: "canvas", instructions: [expect.objectContaining({ kind: "set_field" })], labels: { [PROMPT]: "Hero prompt" }, results: null, undone: [] },
    });
    expect(insertCanvasOpeningIfEmpty).toHaveBeenCalledWith("cl1", "cv1", expect.stringContaining("Ask me to change"));
    expect(vi.mocked(insertTurnTrace).mock.calls[0][0]).toMatchObject({ clientId: "cl1", canvasId: "cv1", messageId: reply.id, createdBy: "u1" });
  });

  it("counts a shot the message names as \"shot N\" as in play, so its action can be changed", async () => {
    vi.mocked(loadCanvasTurnContext).mockResolvedValue({
      snap: snapOf([shotRow(SHOT, "She pours the chai", 3)]), kb: "Brand", script: null, avatars: "",
    });
    const shotModel: AgentModel = async ({ rounds }) => rounds.length === 0
      ? { text: "", calls: [{ id: "c1", name: "set_shot_action", args: { node: "Shot 3", text: "She holds the cup" } }] }
      : { text: "Sent.", calls: [] };
    vi.mocked(openaiAgentModel).mockReturnValue(shotModel);
    const { events } = await send(body({ text: "In shot 3 the avatar holds the cup", openNodeId: null }));
    expect(events.find((e) => e.type === "instruction")?.instruction).toEqual({
      kind: "set_field", nodeId: SHOT, field: "shot.action", before: "She pours the chai", after: "She holds the cup",
    });
  });

  // D607: "make it shorter" after "rewrite shot 3" means shot 3, as in spoken language.
  it("lets a follow-up that names nothing change the shot the conversation last talked about", async () => {
    vi.mocked(loadCanvasTurnContext).mockResolvedValue({
      snap: snapOf([shotRow(SHOT, "She pours the chai, slowly, in the morning light", 3)]), kb: "Brand", script: null, avatars: "",
    });
    vi.mocked(listCanvasMessages).mockResolvedValue([
      { id: "m1", role: "user", content: "rewrite shot 3 to make it longer", card: null, attachments: [], suggestions: [], createdAt: "" },
      { id: "m2", role: "assistant", content: "I've sent Shot 3's new action to the canvas.", card: null, attachments: [], suggestions: [], createdAt: "" },
    ]);
    const shotModel: AgentModel = async ({ rounds }) => rounds.length === 0
      ? { text: "", calls: [{ id: "c1", name: "set_shot_action", args: { node: "Shot 3", text: "She pours the chai" } }] }
      : { text: "Sent.", calls: [] };
    vi.mocked(openaiAgentModel).mockReturnValue(shotModel);
    const { events } = await send(body({ text: "make it shorter", openNodeId: null }));
    expect(events.find((e) => e.type === "instruction")?.instruction).toMatchObject({ kind: "set_field", nodeId: SHOT, after: "She pours the chai" });
  });

  // D642: after changing one shot, selecting another and asking again changes the selected one.
  it("does not let the earlier shot be changed once another shot is selected", async () => {
    vi.mocked(loadCanvasTurnContext).mockResolvedValue({
      snap: snapOf([shotRow(SHOT, "She pours the chai", 3), shotRow(SHOT2, "Close on her smile", 4)]), kb: "Brand", script: null, avatars: "",
    });
    vi.mocked(listCanvasMessages).mockResolvedValue([
      { id: "m1", role: "user", content: "rewrite shot 3", card: null, attachments: [], suggestions: [], createdAt: "" },
      { id: "m2", role: "assistant", content: "I've sent Shot 3's new action to the canvas.", card: null, attachments: [], suggestions: [], createdAt: "" },
    ]);
    const wrongShot: AgentModel = async ({ rounds }) => rounds.length === 0
      ? { text: "", calls: [{ id: "c1", name: "set_shot_action", args: { node: "Shot 3", text: "She sips" } }] }
      : { text: "Sent.", calls: [] };
    vi.mocked(openaiAgentModel).mockReturnValue(wrongShot);
    const { events } = await send(body({ text: "make it shorter", openNodeId: null, selectedIds: [SHOT2] }));
    expect(events.find((e) => e.type === "instruction")).toBeUndefined();
  });

  it("records the model's cost for the agency and client", async () => {
    await send(body());
    expect(openaiAgentModel).toHaveBeenCalledWith(CANVAS_COPILOT_MODEL, expect.objectContaining({ orgId: "org-1", clientId: "cl1", userId: "u1" }));
  });

  it("refuses an empty message", async () => {
    const { res } = await send(body({ text: "  " }));
    expect(res.status).toBe(400);
    expect(insertCanvasMessages).not.toHaveBeenCalled();
  });
});
