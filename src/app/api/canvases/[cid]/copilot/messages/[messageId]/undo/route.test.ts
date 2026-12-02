import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dal", () => ({
  resolveCallerContext: vi.fn(async () => ({ userId: "u1", orgId: "org-1", email: "a@b.c" })),
  resolveOrgId: vi.fn(async () => "org-1"),
}));
vi.mock("@/lib/auth/impersonation", () => ({ resolveImpersonationState: vi.fn(async () => ({ isImpersonating: false })) }));
vi.mock("@/lib/db/impersonation-audit", () => ({ logImpersonationEvent: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "cv1", client_id: "cl1", source_script_id: null, clients: { org_id: "org-1" } }, error: null }) }) }) }),
  }),
}));

vi.mock("@/lib/db/canvas-lock", () => ({ getCanvasLockHolder: vi.fn() }));
vi.mock("@/lib/db/canvas-copilot-messages", () => ({ getCanvasMessage: vi.fn(), setCanvasMessageCard: vi.fn() }));

import { getCanvasLockHolder } from "@/lib/db/canvas-lock";
import { getCanvasMessage, setCanvasMessageCard } from "@/lib/db/canvas-copilot-messages";

const MID = "0b7d7a0e-6a4f-4c0e-9a55-1f1f8f3a2c55";
const params = Promise.resolve({ cid: "cv1", messageId: MID });
const instructions = [
  { kind: "set_field", nodeId: "n1", field: "prompt.text", before: "a", after: "b" },
  { kind: "open_node", nodeId: "n1" },
  { kind: "set_field", nodeId: "n2", field: "shot.action", before: "c", after: "d" },
];
const stored = (over: Record<string, unknown> = {}) => ({
  id: MID, role: "assistant", content: "", attachments: [], suggestions: [], createdAt: "",
  card: { kind: "canvas", instructions, labels: {}, results: [{ ok: true }, { ok: true }, { ok: false, reason: "x" }], undone: [], ...over },
});
const send = async (b: unknown) => {
  const { POST } = await import("./route");
  return POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify(b) }), { params });
};

describe("POST /api/canvases/[cid]/copilot/messages/[messageId]/undo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCanvasLockHolder).mockResolvedValue("s1");
    vi.mocked(getCanvasMessage).mockResolvedValue(stored() as never);
  });

  it("reads the lock and the message in one round, and still refuses before any write", async () => {
    let release!: (holder: string) => void;
    vi.mocked(getCanvasLockHolder).mockReturnValue(new Promise((resolve) => { release = resolve; }));
    vi.mocked(getCanvasMessage).mockResolvedValue(null);
    const pending = send({ sessionId: "s1", index: 0 });
    await vi.waitFor(() => expect(getCanvasMessage).toHaveBeenCalled());
    release("other");
    expect((await pending).status).toBe(409);
    expect(setCanvasMessageCard).not.toHaveBeenCalled();
  });

  it("refuses a session that does not hold the canvas, and writes nothing", async () => {
    vi.mocked(getCanvasLockHolder).mockResolvedValue("other");
    expect((await send({ sessionId: "s1", index: 0 })).status).toBe(409);
    expect(setCanvasMessageCard).not.toHaveBeenCalled();
  });

  it("records the index once", async () => {
    const res = await send({ sessionId: "s1", index: 0 });
    expect(res.status).toBe(200);
    expect(setCanvasMessageCard).toHaveBeenCalledTimes(1);
    expect(setCanvasMessageCard).toHaveBeenCalledWith("cv1", MID, expect.objectContaining({ undone: [0] }));
    expect((await res.json()).message.card.undone).toEqual([0]);
  });

  it("refuses an index already undone, with no write", async () => {
    vi.mocked(getCanvasMessage).mockResolvedValue(stored({ undone: [0] }) as never);
    const res = await send({ sessionId: "s1", index: 0 });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Nothing to undo");
    expect(setCanvasMessageCard).not.toHaveBeenCalled();
  });

  it("refuses an instruction that is not a set_field, one that failed, or one out of range", async () => {
    for (const index of [1, 2, 9]) expect((await send({ sessionId: "s1", index })).status).toBe(409);
    vi.mocked(getCanvasMessage).mockResolvedValue(stored({ results: null }) as never);
    expect((await send({ sessionId: "s1", index: 0 })).status).toBe(409);
    expect(setCanvasMessageCard).not.toHaveBeenCalled();
  });

  it("refuses a message that is gone, and a bad index", async () => {
    expect((await send({ sessionId: "s1", index: -1 })).status).toBe(400);
    vi.mocked(getCanvasMessage).mockResolvedValue(null);
    expect((await send({ sessionId: "s1", index: 0 })).status).toBe(404);
  });
});
