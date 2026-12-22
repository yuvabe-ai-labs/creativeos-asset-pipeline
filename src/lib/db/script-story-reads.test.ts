import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("server-only", () => ({}));
const mockFrom = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: () => ({ from: mockFrom }) }));
import { getScriptNodeShots } from "./nodes";
import { getScriptPeople } from "./scripts";

type Call = { table: string; select?: string; eq: Array<[string, unknown]> };
function stub(result: unknown) {
  const calls: Call[] = [];
  mockFrom.mockImplementation((table: string) => {
    const call: Call = { table, eq: [] };
    calls.push(call);
    const q: any = {
      select: (cols: string) => { call.select = cols; return q; },
      eq: (c: string, v: unknown) => { call.eq.push([c, v]); return q; },
      maybeSingle: async () => ({ data: result, error: null }),
    };
    return q;
  });
  return calls;
}
beforeEach(() => mockFrom.mockReset());

describe("getScriptNodeShots (D621)", () => {
  it("reads only the script id and the shots, from a Script node of the asking client", async () => {
    const calls = stub({ script_id: "s1", active: { shots: [{ label: "S1", description: "balcony" }, { description: "stall" }] } });
    expect(await getScriptNodeShots("n1", "client-1")).toEqual({ scriptId: "s1", shots: [{ label: "S1", text: "balcony" }, { label: "S2", text: "stall" }] });
    expect(calls[0].eq).toEqual([["id", "n1"], ["type", "script"], ["canvases.client_id", "client-1"]]);
    expect(calls[0].select).toContain("data->assets->>scriptId");
    expect(calls[0].select).toContain("output->visual_script->shots");
  });
  it("is null for a node of another client, or no node", async () => {
    stub(null);
    expect(await getScriptNodeShots("n1", "client-2")).toBeNull();
  });
});

describe("getScriptPeople (D621)", () => {
  it("reads only the cast and on-screen lists, within the client", async () => {
    const calls = stub({ cast: [{ id: "papa", name: "Papa", isLead: true, description: "x", manner: " Calm. ", avatarId: "a1", look: " grey beard ", voice: "" }, { id: 3 }], shots: [{ onScreen: ["papa", 7], vo: " Papa (to camera): Hello. " }, { visual: "no list" }], region: "Urban India", scriptType: "founder-led" });
    expect(await getScriptPeople("client-1", "11111111-1111-4111-8111-111111111111")).toEqual({
      // D687 — with the description, avatar, look and voice the dialogue writer uses.
      cast: [{ id: "papa", name: "Papa", isLead: true, manner: "Calm.", description: "x", avatarId: "a1", look: "grey beard", voice: "" }],
      onScreen: [["papa"], []],
      // D691 — each shot's lines with their labels, and the reel's region.
      vo: ["Papa (to camera): Hello.", ""],
      region: "Urban India",
      // D623 — the script's type and each person's manner come with it.
      scriptType: "founder-led",
      // D634 — how the food is made and the products' words; none here.
      howItsMade: "",
      products: [],
    });
    expect(calls[0].table).toBe("client_scripts");
    expect(calls[0].select).toBe("cast:doc->cast, shots:doc->shots, scriptType:doc->scriptType, howItsMade:doc->context->howItsMade, region:doc->header->region, products:doc->products");
    expect(calls[0].eq).toContainEqual(["client_id", "client-1"]);
  });
  it("asks nothing for a malformed id", async () => {
    stub(null);
    expect(await getScriptPeople("client-1", "not-a-uuid")).toBeNull();
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe("getScriptPeople food words (D634)", () => {
  it("reads how the food is made and each product's size and look, never its pictures", async () => {
    stub({ cast: [], shots: [], scriptType: null, howItsMade: " Rolled thin, cooked on a flat pan. ", products: [{ name: "Pouch", size: "200 g", looks: "beige flour", images: [{ url: "x" }] }, { id: 2 }] });
    const people = await getScriptPeople("client-1", "11111111-1111-4111-8111-111111111111");
    expect(people?.howItsMade).toBe("Rolled thin, cooked on a flat pan.");
    expect(people?.products).toEqual([{ name: "Pouch", size: "200 g", looks: "beige flour" }]);
  });
});

