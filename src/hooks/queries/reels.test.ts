import { describe, it, expect, vi } from "vitest";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import { reel, shot } from "@/lib/reels/__tests__/fixtures";
import { HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import type { VideoModels } from "@/lib/ai-models/model-lists";
import type { ReelClip } from "@/lib/reels/schema";
import { clipModelsFrom, reelKeys, reelsPollMs, REELS_POLL_MS, saveEndWordsOptions, saveFinishSettingsOptions, withEndWords, withFinishSettings, withShotOrder, withShotText } from "./reels";
import { DEFAULT_TRANSITIONS } from "@/lib/reels/constants";

const saveFinishSettings = vi.hoisted(() => vi.fn());
const saveEndWords = vi.hoisted(() => vi.fn());
vi.mock("@/services/reels.service", () => ({ reelsService: { saveFinishSettings, saveEndWords } }));

describe("reelsPollMs", () => {
  it("looks again only while a reel is being written or drawn", () => {
    expect(reelsPollMs(undefined)).toBe(false);
    expect(reelsPollMs([reel({ status: "ready" }), reel({ status: "failed" })])).toBe(false);
    expect(reelsPollMs([reel({ status: "ready" }), reel({ status: "drawing" })])).toBe(REELS_POLL_MS);
    expect(reelsPollMs([reel({ status: "writing" })])).toBe(REELS_POLL_MS);
  });
});

describe("reelsPollMs with clips", () => {
  const clip = (status: ReelClip["status"]) => ({ id: "c", status } as ReelClip);
  it("looks again while a clip is being made, on a board or a list row", () => {
    expect(reelsPollMs([reel({ status: "ready", clips: [clip("making")] })])).toBe(REELS_POLL_MS);
    expect(reelsPollMs([reel({ status: "ready", clips: [clip("ready"), clip("failed")] })])).toBe(false);
    expect(reelsPollMs([{ status: "ready", clip: "making" }])).toBe(REELS_POLL_MS);
    expect(reelsPollMs([{ status: "ready", clip: "ready" }, { status: "ready", clip: null }])).toBe(false);
  });
});

describe("reelsPollMs while a reel is finished", () => {
  const clip = (status: ReelClip["status"], finish: "working" | "done" | "failed" | null) => ({ id: "c", status, finish: finish ? { status: finish } : null } as ReelClip);
  it("looks again while the newest clip is being finished, on a board or a list row", () => {
    expect(reelsPollMs([reel({ status: "ready", clips: [clip("ready", "working")] })])).toBe(REELS_POLL_MS);
    expect(reelsPollMs([{ status: "ready", clip: "ready", finish: "working" }])).toBe(REELS_POLL_MS);
  });
  it("stops once every finish is done or has failed", () => {
    expect(reelsPollMs([reel({ status: "ready", clips: [clip("ready", "done")] }), reel({ status: "ready", clips: [clip("ready", "failed")] })])).toBe(false);
    expect(reelsPollMs([{ status: "ready", clip: "ready", finish: "done" }, { status: "ready", clip: "ready", finish: null }])).toBe(false);
  });
  it("an older version left unfinished never keeps the page asking", () => {
    expect(reelsPollMs([reel({ status: "ready", clips: [clip("ready", "working"), clip("ready", "done")] })])).toBe(false);
  });
});

describe("clipModelsFrom", () => {
  const spec = (id: string, ratioName: string, options: string[], duration?: { min: number; max: number }) => ({
    id, label: `Label ${id}`, maxDurationSeconds: 15,
    params: [
      { name: ratioName, constraints: { type: "select", options } },
      ...(duration ? [{ name: "duration", constraints: { type: "slider", ...duration } }] : []),
    ],
  });
  const models = { all: [
    spec("other:model", "ratio", ["9:16"]),
    spec(HAPPY_WAN_PRIME_MODEL_ID, "aspect_ratio", ["16:9", "1:1"], { min: 3, max: 10 }),
    spec(SEEDANCE_MODEL_ID, "ratio", ["16:9", "9:16", "adaptive"], { min: 4, max: 15 }),
  ] } as unknown as VideoModels;

  it("keeps the three clip models, in clip order, with their seconds and shapes", () => {
    const out = clipModelsFrom(models);
    expect(out.map((m) => m.id)).toEqual([SEEDANCE_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID]);
    expect(out[0]).toMatchObject({ label: `Label ${SEEDANCE_MODEL_ID}`, limits: { min: 4, max: 15 }, shapes: ["9:16", "16:9"] });
    expect(out[1].limits).toEqual({ min: 3, max: 10 });
    expect(out[1].shapes).toEqual(["16:9"]);
  });
  it("falls back to one to the longest clip when the row has no slider", () => {
    const out = clipModelsFrom({ all: [spec(HAPPY_WAN_MODEL_ID, "aspect_ratio", ["9:16"])] } as unknown as VideoModels);
    expect(out[0].limits).toEqual({ min: 1, max: 15 });
  });
});

describe("withShotText", () => {
  const a = reel({ id: "a", shots: [shot(1), shot(2)] });
  const b = reel({ id: "b", shots: [shot(1)] });

  it("changes one word of one shot of one reel, and nothing else", () => {
    const next = withShotText([a, b], { reelId: "a", shotId: "shot-2", key: "line", value: "New line" });
    expect(next[0].shots[1].text.line).toBe("New line");
    expect(next[0].shots[0]).toBe(a.shots[0]);
    expect(next[1]).toBe(b);
    expect(a.shots[1].text.line).toBe("Line 2");
  });
  it("gives the same page back when nothing changes or the shot is not there", () => {
    const page = [a, b];
    expect(withShotText(page, { reelId: "a", shotId: "shot-2", key: "line", value: "Line 2" })).toBe(page);
    expect(withShotText(page, { reelId: "b", shotId: "shot-2", key: "line", value: "x" })).toBe(page);
    expect(withShotText(page, { reelId: "z", shotId: "shot-1", key: "seconds", value: 4 })).toBe(page);
  });
});

describe("withShotOrder", () => {
  const a = reel({ id: "a", shots: [shot(1), shot(2), shot(3)] });
  const b = reel({ id: "b", shots: [shot(1)] });

  it("puts the shots in the order given and numbers positions from 0", () => {
    const next = withShotOrder([a, b], "a", ["shot-3", "shot-1", "shot-2"]);
    expect(next[0].shots.map((s) => s.id)).toEqual(["shot-3", "shot-1", "shot-2"]);
    expect(next[0].shots.map((s) => s.position)).toEqual([0, 1, 2]);
    expect(next[1]).toBe(b);
  });
  it("drops a shot the order leaves out and renumbers", () => {
    const next = withShotOrder([a, b], "a", ["shot-1", "shot-3"]);
    expect(next[0].shots.map((s) => [s.id, s.position])).toEqual([["shot-1", 0], ["shot-3", 1]]);
  });
  it("gives the same array back when nothing would change or the order is not valid", () => {
    const page = [a, b];
    expect(withShotOrder(page, "a", ["shot-1", "shot-2", "shot-3"])).toBe(page);
    expect(withShotOrder(page, "a", [])).toBe(page);
    expect(withShotOrder(page, "a", ["shot-1", "shot-1"])).toBe(page);
    expect(withShotOrder(page, "a", ["shot-1", "shot-9"])).toBe(page);
    expect(withShotOrder(page, "z", ["shot-1"])).toBe(page);
  });
});

describe("a reel's caption style on the board (D734)", () => {
  const A = reel({ id: "a", finishSettings: { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false } });
  const B = reel({ id: "b", finishSettings: { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false } });
  it("changes the one reel, and leaves the others as they are", () => {
    const next = withFinishSettings([A, B], "b", { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false });
    expect(next[1].finishSettings).toEqual({ captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false });
    expect(next[0]).toBe(A);
  });
  it("changes the reel when its tiles change, and gives the same list back when only their order does", () => {
    const list = [A, B];
    expect(withFinishSettings(list, "a", { captionStyle: "highlight", transitions: ["dip", "zoom", "leak", "flash"], endCard: "over", useName: false })).toBe(list);
    expect(withFinishSettings(list, "a", { captionStyle: "highlight", transitions: ["flash"], endCard: "over", useName: false })[0].finishSettings.transitions).toEqual(["flash"]);
  });
  it("gives the same list back when nothing changes (rule 4)", () => {
    const list = [A, B];
    expect(withFinishSettings(list, "a", { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false })).toBe(list);
    expect(withFinishSettings(list, "nope", { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false })).toBe(list);
  });

  const key = reelKeys.batch("c1", "batch-1");
  const press = (client: QueryClient) => new MutationObserver(client, saveFinishSettingsOptions(client, "c1", "batch-1", "b")).mutate({ reelId: "b", settings: { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false } });
  it("the tile shows at once, and the save names the reel and the style", async () => {
    const client = new QueryClient();
    client.setQueryData(key, [A, B]);
    let seenWhileSaving: unknown;
    saveFinishSettings.mockImplementation(async () => {
      seenWhileSaving = client.getQueryData<typeof A[]>(key)?.[1].finishSettings;
      return { settings: { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false } };
    });
    await press(client);
    expect(saveFinishSettings).toHaveBeenCalledWith("c1", "b", { captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false });
    expect(seenWhileSaving).toEqual({ captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false });
    expect(client.getQueryData<typeof A[]>(key)?.[1].finishSettings).toEqual({ captionStyle: "slam", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false });
  });
  it("is put back when the save fails", async () => {
    const client = new QueryClient();
    client.setQueryData(key, [A, B]);
    saveFinishSettings.mockRejectedValue(new Error("offline"));
    await press(client).catch(() => undefined);
    expect(client.getQueryData<typeof A[]>(key)?.[1].finishSettings).toEqual({ captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false });
  });
  it("saves for one reel run one after another: the same scope for one reel, another for the next reel", () => {
    const client = new QueryClient();
    const scope = (reelId: string) => saveFinishSettingsOptions(client, "c1", "batch-1", reelId).scope;
    expect(scope("a")?.id).toEqual(expect.any(String));
    expect(scope("a")).toEqual(scope("a"));
    expect(scope("a")?.id).not.toBe(scope("b")?.id);
  });
});

describe("saving the end card's words (D740)", () => {
  const OLD = { line: "Old line", button: "Shop now", where: "" };
  const NEW = { line: "New line", button: "Shop now", where: "" };
  const A = reel({ id: "a", endWords: OLD });
  const B = reel({ id: "b", endWords: OLD });
  const key = reelKeys.batch("c1", "batch-1");
  const wordsOf = (client: QueryClient) => client.getQueryData<typeof A[]>(key)?.[1].endWords;
  const save = (client: QueryClient, words = NEW) => new MutationObserver(client, saveEndWordsOptions(client, "c1", "batch-1", "b")).mutate({ reelId: "b", words });

  it("changes the one reel, and gives the same list back when nothing changes (rule 4)", () => {
    const list = [A, B];
    expect(withEndWords(list, "b", NEW)[1].endWords).toEqual(NEW);
    expect(withEndWords(list, "b", NEW)[0]).toBe(A);
    expect(withEndWords(list, "b", { ...OLD })).toBe(list);
    expect(withEndWords(list, "nope", NEW)).toBe(list);
  });
  it("shows them at once, and names the reel and the words", async () => {
    const client = new QueryClient();
    client.setQueryData(key, [A, B]);
    let seen: unknown;
    saveEndWords.mockImplementation(async () => { seen = wordsOf(client); return { words: NEW }; });
    await save(client);
    expect(saveEndWords).toHaveBeenCalledWith("c1", "b", NEW);
    expect(seen).toEqual(NEW);
    expect(wordsOf(client)).toEqual(NEW);
  });
  it("are put back when the save fails, and a later save's words are left alone", async () => {
    const client = new QueryClient();
    client.setQueryData(key, [A, B]);
    saveEndWords.mockRejectedValue(new Error("offline"));
    await save(client).catch(() => undefined);
    expect(wordsOf(client)).toEqual(OLD);
    const LATER = { ...NEW, line: "Later line" };
    saveEndWords.mockImplementation(async () => { client.setQueryData(key, [A, { ...B, endWords: LATER }]); throw new Error("offline"); });
    await save(client).catch(() => undefined);
    expect(wordsOf(client)).toEqual(LATER);
  });
});

describe("reelKeys.finishPreview", () => {
  it("keys a preview under its reel and clip version, apart from the board's polled read", () => {
    expect(reelKeys.finishPreview("c1", "r1", "v1", "f1")).toEqual(["reels", "c1", "finish-preview", "r1", "v1", "f1"]);
    expect(reelKeys.finishPreview("c1", "r1", "v1", "f1")).not.toEqual(expect.arrayContaining(["batch"]));
  });
});
