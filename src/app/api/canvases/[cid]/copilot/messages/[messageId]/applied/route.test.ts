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
];
const stored = (results: unknown = null) => ({
  id: MID, role: "assistant", content: "", attachments: [], suggestions: [], createdAt: "",
  card: { kind: "canvas", instructions, labels: {}, results, undone: [] },
});
const send = async (b: unknown) => {
  const { POST } = await import("./route");
  return POST(new NextRequest("http://localhost/x", { method: "POST", body: JSON.stringify(b) }), { params });
};
const ok2 = [{ ok: true }, { ok: false, reason: "node gone" }];

describe("POST /api/canvases/[cid]/copilot/messages/[messageId]/applied", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCanvasLockHolder).mockResolvedValue("s1");
    vi.mocked(getCanvasMessage).mockResolvedValue(stored() as never);
  });

  it("reads the lock and the message in one round, and still refuses before any write", async () => {
    let release!: (holder: string) => void;
    vi.mocked(getCanvasLockHolder).mockReturnValue(new Promise((resolve) => { release = resolve; }));
    vi.mocked(getCanvasMessage).mockResolvedValue(null);
    const pending = send({ sessionId: "s1", results: ok2 });
    await vi.waitFor(() => expect(getCanvasMessage).toHaveBeenCalled());
    release("other");
    expect((await pending).status).toBe(409);
    expect(setCanvasMessageCard).not.toHaveBeenCalled();
  });

  it("refuses a session that does not hold the canvas, and writes nothing", async () => {
    vi.mocked(getCanvasLockHolder).mockResolvedValue("other");
    const res = await send({ sessionId: "s1", results: ok2 });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Someone else has this canvas open." });
    expect(setCanvasMessageCard).not.toHaveBeenCalled();
  });

  it("stores the results once and returns the message", async () => {
    const res = await send({ sessionId: "s1", results: ok2 });
    expect(res.status).toBe(200);
    expect(setCanvasMessageCard).toHaveBeenCalledTimes(1);
    expect(setCanvasMessageCard).toHaveBeenCalledWith("cv1", MID, expect.objectContaining({ kind: "canvas", results: ok2, undone: [] }));
    expect((await res.json()).message.card.results).toEqual(ok2);
  });

  it("refuses a second confirmation: the first write wins", async () => {
    vi.mocked(getCanvasMessage).mockResolvedValue(stored(ok2) as never);
    const res = await send({ sessionId: "s1", results: ok2 });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("Already confirmed");
    expect(setCanvasMessageCard).not.toHaveBeenCalled();
  });

  it("refuses results that do not match the instructions", async () => {
    const res = await send({ sessionId: "s1", results: [{ ok: true }] });
    expect(res.status).toBe(400);
    expect(setCanvasMessageCard).not.toHaveBeenCalled();
  });

  it("refuses a message that is gone or is not a canvas card", async () => {
    vi.mocked(getCanvasMessage).mockResolvedValue(null);
    expect((await send({ sessionId: "s1", results: ok2 })).status).toBe(404);
    vi.mocked(getCanvasMessage).mockResolvedValue({ ...stored(), card: { kind: "note" } } as never);
    expect((await send({ sessionId: "s1", results: ok2 })).status).toBe(404);
    expect(setCanvasMessageCard).not.toHaveBeenCalled();
  });
});
