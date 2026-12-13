import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { rosterFor, applyMentions, sumUsage } from "../run";

const up = (nodeId: string, type: string, picture: any, url: string, versionId: string | null = null) =>
  ({ nodeId, versionId, label: "File", type, text: "", fileKind: "image", fileUrl: url, picture });

describe("rosterFor", () => {
  it("asks for cards only for pictures the canvas does not know, with their context", async () => {
    const ensure = vi.fn(async () => new Map([["u2", { kind: "product" as const, name: "Toyota Camry Sedan", about: "Silver sedan" }]]));
    const instructions = vi.fn(async () => new Map([["c1", ["@[Avatar: Ananya](a1) on the sofa", "warmer light"]]]));
    const roster = await rosterFor([
      up("a1", "file", { source: "avatar", name: "Ananya" }, "u1"),
      up("f1", "file", { source: "upload", name: "ChatGPT Image.png" }, "u2"),
      up("c1", "composite", { source: "generated", name: null }, "u3", "v3"),
    ] as any, { orgId: "o1" }, { ensure, instructions });
    expect(instructions).toHaveBeenCalledWith([{ nodeId: "c1", versionId: "v3" }]);
    expect(ensure).toHaveBeenCalledWith([
      { url: "u2", ctx: { filename: "ChatGPT Image.png" } },
      { url: "u3", ctx: { prompt: "Ananya on the sofa Then edited: warmer light" } },
    ], { orgId: "o1" });
    expect(roster.map((r) => r.handle)).toEqual(["ananya", "toyota-camry-sedan", "generated-picture"]);
    expect(roster[2].label).toBe('generated picture · untitled · made from: Ananya (avatar) · asked for: "Ananya on the sofa Then edited: warmer light"');
  });
  it("still builds labels when the instruction lookup fails", async () => {
    const roster = await rosterFor([up("c1", "composite", { source: "generated", name: null }, "u3", "v3")] as any, { orgId: "o1" }, {
      ensure: async () => new Map(), instructions: async () => { throw new Error("db down"); },
    });
    expect(roster[0].label).toBe("generated picture · untitled");
  });
});

describe("applyMentions", () => {
  it("returns each beat's text with its chips", async () => {
    const roster = await rosterFor([up("a1", "file", { source: "avatar", name: "Ananya" }, "u1")] as any, { orgId: "o1" }, { ensure: async () => new Map(), instructions: async () => new Map() });
    expect(applyMentions([{ cutId: "c1", text: "Ananya waves.", mentions: [{ ref: "ananya", phrase: "Ananya" }] }], roster, new Set()))
      .toEqual([{ cutId: "c1", text: "Ananya @[Avatar: Ananya](a1) waves." }]);
  });
});

describe("sumUsage", () => {
  it("adds the retry's tokens to the first call's", () => {
    expect(sumUsage({ prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } as any, { prompt_tokens: 12, completion_tokens: 6, total_tokens: 18 } as any))
      .toMatchObject({ prompt_tokens: 22, completion_tokens: 11, total_tokens: 33 });
    expect(sumUsage(null, { prompt_tokens: 1 } as any)).toEqual({ prompt_tokens: 1 });
  });
});

describe("sumUsage details", () => {
  it("also adds cached and reasoning token details from either side", () => {
    const a = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, prompt_tokens_details: { cached_tokens: 4 }, completion_tokens_details: { reasoning_tokens: 2 } } as any;
    const b = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, prompt_tokens_details: { cached_tokens: 1 } } as any;
    expect(sumUsage(a, b)).toMatchObject({ prompt_tokens: 20, prompt_tokens_details: { cached_tokens: 5 }, completion_tokens_details: { reasoning_tokens: 2 } });
    expect(sumUsage(b, { prompt_tokens: 1 } as any)).toMatchObject({ prompt_tokens_details: { cached_tokens: 1 } });
  });
});
