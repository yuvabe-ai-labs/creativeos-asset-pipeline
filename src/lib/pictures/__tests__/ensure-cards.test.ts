import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { ensureCards } from "../ensure-cards";
import type { PictureCard } from "@/lib/db/media-cards";

const TUMBLER: PictureCard = { kind: "product", name: "Sage tumbler", about: "Sage-green insulated tumbler" };
const MUG: PictureCard = { kind: "product", name: "Green mug", about: "Matte sage-green mug" };

describe("ensureCards", () => {
  it("reads every card in one query and writes only the missing ones, then saves them", async () => {
    const list = vi.fn(async () => new Map([["u1", TUMBLER]]));
    const write = vi.fn(async () => MUG);
    const save = vi.fn(async () => {});
    const out = await ensureCards([{ url: "u1", ctx: {} }, { url: "u2", ctx: { filename: "IMG_1.jpg" } }], undefined, { list, write, save });
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith(["u1", "u2"]);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith("u2", { filename: "IMG_1.jpg" }, undefined);
    expect(save).toHaveBeenCalledWith([{ url: "u2", card: MUG, model: "gpt-6-luna" }]);
    expect(out.get("u1")).toEqual(TUMBLER);
    expect(out.get("u2")).toEqual(MUG);
  });
  it("leaves a picture out when its card call fails, and still saves the others", async () => {
    const write = vi.fn(async (url: string) => (url === "u1" ? null : MUG));
    const save = vi.fn(async () => {});
    const out = await ensureCards([{ url: "u1", ctx: {} }, { url: "u2", ctx: {} }], undefined, { list: async () => new Map(), write, save });
    expect(out.has("u1")).toBe(false);
    expect(save).toHaveBeenCalledWith([{ url: "u2", card: MUG, model: "gpt-6-luna" }]);
  });
  it("never fails the write when the cache cannot be read or saved", async () => {
    const out = await ensureCards([{ url: "u1", ctx: {} }], undefined, {
      list: async () => { throw new Error("db down"); },
      write: async () => MUG,
      save: async () => { throw new Error("db down"); },
    });
    expect(out.get("u1")).toEqual(MUG);
  });
  it("asks for each URL once", async () => {
    const list = vi.fn(async () => new Map());
    const write = vi.fn(async () => MUG);
    await ensureCards([{ url: "u1", ctx: {} }, { url: "u1", ctx: {} }], undefined, { list, write, save: async () => {} });
    expect(list).toHaveBeenCalledWith(["u1"]);
    expect(write).toHaveBeenCalledTimes(1);
  });
});
