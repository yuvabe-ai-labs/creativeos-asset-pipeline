import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/route-helpers", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/route-helpers")>("@/lib/api/route-helpers");
  return {
    ...actual,
    withNode: (_req: Request, _params: unknown, _guard: unknown, fn: (...a: unknown[]) => Promise<Response>) =>
      fn("node-1", { canvas_id: "cv-1" }, { userId: "u1", email: "u@x.com" }, "client-1", "org-1"),
  };
});
vi.mock("@/lib/storage/gcs", () => ({ publicUrlFor: (p: string) => `https://storage.googleapis.com/bucket/${p}` }));
const ensureCards = vi.fn();
vi.mock("@/lib/pictures/ensure-cards", () => ({ ensureCards: (...a: unknown[]) => ensureCards(...a) }));

import { POST } from "./route";

const OWN = "https://storage.googleapis.com/bucket/clients/client-1/canvases/cv-1/nodes/node-1/files/abc.png";
const post = (body: unknown) => POST(new Request("http://x", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: "node-1" }) });

beforeEach(() => vi.clearAllMocks());

describe("POST /api/nodes/:id/picture-card (D620)", () => {
  it("names the node's own upload, with its file name, and records the cost to this node", async () => {
    ensureCards.mockResolvedValueOnce(new Map([[OWN, { kind: "product", name: "Chai pouch", about: "Red pouch" }]]));
    const res = await post({ url: OWN, filename: "IMG_2041.png" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ names: { [OWN]: { kind: "product", name: "Chai pouch" } } });
    expect(ensureCards).toHaveBeenCalledWith([{ url: OWN, ctx: { filename: "IMG_2041.png" } }], {
      orgId: "org-1", clientId: "client-1", userId: "u1", userEmail: "u@x.com", nodeId: "node-1",
    });
  });

  it("refuses a picture outside this node's upload folder, and calls nothing", async () => {
    for (const url of ["https://storage.googleapis.com/bucket/clients/client-2/canvases/cv-1/nodes/node-1/files/a.png", "https://evil/x.png", ""]) {
      expect((await post({ url })).status).toBe(400);
    }
    expect(ensureCards).not.toHaveBeenCalled();
  });

  it("answers with no name when the card could not be written", async () => {
    ensureCards.mockResolvedValueOnce(new Map());
    expect(await (await post({ url: OWN })).json()).toEqual({ names: {} });
  });
});
