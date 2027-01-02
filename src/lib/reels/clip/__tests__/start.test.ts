import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const m = vi.hoisted(() => ({
  getReelForRun: vi.fn(), getAiCatalog: vi.fn(), getAvatar: vi.fn(),
  insertGeneration: vi.fn(), failGeneration: vi.fn(), failStaleReelVideo: vi.fn(),
  reserveCredits: vi.fn(), refundReservation: vi.fn(), trigger: vi.fn(), availableCredits: vi.fn(),
}));
vi.mock("@/lib/billing/available", () => ({ availableCredits: m.availableCredits }));
vi.mock("@/lib/db/reels", () => ({ getReelForRun: m.getReelForRun }));
vi.mock("@/lib/ai-models/catalog", () => ({ getAiCatalog: m.getAiCatalog }));
vi.mock("@/lib/db/avatars", () => ({ getAvatar: m.getAvatar }));
vi.mock("@/lib/db/generations", async () => {
  const actual = await vi.importActual<typeof import("@/lib/db/generations")>("@/lib/db/generations");
  return { isReelVideoBusy: actual.isReelVideoBusy, insertGeneration: m.insertGeneration, failGeneration: m.failGeneration, failStaleReelVideo: m.failStaleReelVideo };
});
vi.mock("@/lib/db/credit-transactions", async () => {
  const actual = await vi.importActual<typeof import("@/lib/db/credit-transactions")>("@/lib/db/credit-transactions");
  return { CreditLimitError: actual.CreditLimitError, reserveCredits: m.reserveCredits, refundReservation: m.refundReservation };
});
vi.mock("@/lib/storage", () => ({
  isOwnStoredUrl: (url: string) => url.startsWith("https://storage.googleapis.com/b/"),
  uploadProductPicture: vi.fn(),
  isReelPersonUrl: (url: string, clientId: string, reelId: string) => url.startsWith(`https://storage.googleapis.com/b/clients/${clientId}/reels/${reelId}/person/`),
  isProductPictureUrl: (url: string, clientId: string) => url.startsWith(`https://storage.googleapis.com/b/clients/${clientId}/products/`),
}));

// The real price, watched: a test reads what it was asked for.
vi.mock("../price", async () => {
  const actual = await vi.importActual<typeof import("../price")>("../price");
  return { ...actual, clipPrice: vi.fn(actual.clipPrice) };
});

import { SEEDANCE_MODEL_ID, HAPPY_WAN_MODEL_ID } from "@/lib/ai-models/model-ids";
import { seededModelCatalog, withModel, withPrice } from "@/lib/ai-models/test-catalog";
import { currentPrice } from "@/lib/ai-models/pricing";
import { GENERATED, makeAvatar, makeImage } from "@/lib/avatars/__tests__/fixtures";
import { reel, shot } from "../../__tests__/fixtures";
import { CLIP_BUSY, CLIP_FAILED } from "../../constants";
import type { MakeClipBody } from "../../schema";
import { SEEDANCE_NO_PHOTO } from "../models";
import { clipPrice } from "../price";
import { CLIP_REFUSALS } from "../request";
import { ClipRefused, startClip } from "../start";
import { creditLimitError } from "@/lib/billing/credit-limit-error";

const CLIENT = "client-1";
const REEL = "55555555-5555-4555-8555-555555555555";
const AVATAR = "77777777-7777-4777-8777-777777777777";
const P1 = "https://x/p1.jpg";
const P2 = "https://x/p2.jpg";
const FRONT = "https://storage.googleapis.com/b/clients/client-1/avatars/a1/front/face.png";

const base = seededModelCatalog();
const catalog = withPrice(base, { ...currentPrice(base, SEEDANCE_MODEL_ID, new Date())!, id: "hw", modelId: HAPPY_WAN_MODEL_ID });
const theReel = (over: Parameters<typeof reel>[0] = {}) => reel({ id: REEL, clientId: CLIENT, pictures: [P1, P2], ...over });
const found = (over: Parameters<typeof reel>[0] = {}) => ({ reel: theReel(over), orgId: "org-1", pictures: [P1, P2], createdBy: "u0" });
const seedreamAvatar = () => makeAvatar({ id: AVATAR, clientId: CLIENT, front: { ...makeImage(GENERATED), url: FRONT } });
const body = (over: Partial<MakeClipBody> = {}): MakeClipBody =>
  ({ modelId: SEEDANCE_MODEL_ID, shape: "9:16", avatar: { kind: "avatar", avatarId: AVATAR }, skipped: [], ...over });
const start = (b: MakeClipBody = body()) =>
  startClip({ orgId: "org-1", clientId: CLIENT, reelId: REEL, userId: "user-1", userEmail: "a@b.c", body: b }, { trigger: m.trigger as never });
const refusal = async (p: Promise<unknown>) => {
  const e = await p.then(() => null, (err: unknown) => err);
  expect(e).toBeInstanceOf(ClipRefused);
  return e as ClipRefused;
};

beforeEach(() => {
  vi.clearAllMocks();
  m.getReelForRun.mockResolvedValue(found());
  m.getAiCatalog.mockResolvedValue(catalog);
  m.getAvatar.mockResolvedValue(seedreamAvatar());
  m.insertGeneration.mockResolvedValue({ id: "gen-1", created_at: new Date().toISOString() });
  m.failGeneration.mockResolvedValue(undefined);
  m.failStaleReelVideo.mockResolvedValue(null);
  m.reserveCredits.mockResolvedValue({ ok: true });
  m.refundReservation.mockResolvedValue(undefined);
  m.trigger.mockResolvedValue({ id: "run-1" });
  m.availableCredits.mockResolvedValue(null);
});

describe("startClip", () => {
  it("a good press records one video run for the reel, reserves once and starts one background task", async () => {
    expect(await start(body({ skipped: [P2] }))).toEqual({ clipId: "gen-1" });
    expect(m.insertGeneration).toHaveBeenCalledTimes(1);
    const g = m.insertGeneration.mock.calls[0][0];
    expect(g).toMatchObject({ reelId: REEL, orgId: "org-1", clientId: CLIENT, userId: "user-1", userEmail: "a@b.c", type: "video", modelUsed: SEEDANCE_MODEL_ID });
    expect(g.nodeId).toBeUndefined();
    expect(g.modelPriceId).toBe(currentPrice(catalog, SEEDANCE_MODEL_ID, new Date())!.id);
    expect(g.paramsSnapshot).toMatchObject({ duration: 18, ratio: "9:16" });
    expect(g.inputsSnapshot.referenceUrls).toEqual([P1, FRONT]);
    expect(g.inputsSnapshot.prompt).toContain("@Image 1 shows the product");
    expect(g.inputsSnapshot.clip).toEqual({
      shape: "9:16", resolution: "1080p", seconds: 18, avatar: { kind: "avatar", avatarId: AVATAR, url: FRONT }, skipped: [P2], pictures: [P1],
      shots: theReel().shots.map((s) => s.text),
    });
    expect(m.reserveCredits).toHaveBeenCalledTimes(1);
    expect(m.reserveCredits.mock.calls[0][0]).toBe("org-1");
    expect(m.reserveCredits.mock.calls[0][1]).toBe("gen-1");
    expect(m.reserveCredits.mock.calls[0][2]).toBeGreaterThan(0);
    expect(m.trigger).toHaveBeenCalledTimes(1);
    // D744 — a Seedance clip's prompt is rewritten first: that task starts video-generate itself.
    expect(m.trigger).toHaveBeenCalledWith("template-reel-clip-prompt", {
      generationId: "gen-1", modelId: SEEDANCE_MODEL_ID, prompt: g.inputsSnapshot.prompt, referenceUrls: [P1, FRONT],
      params: g.paramsSnapshot, recordFor: { orgId: "org-1", clientId: CLIENT, userId: "user-1", userEmail: "a@b.c" },
    });
    expect(g.inputsSnapshot.steps).toEqual([{ key: "prompt", result: null }]);
    expect(m.reserveCredits.mock.invocationCallOrder[0]).toBeLessThan(m.trigger.mock.invocationCallOrder[0]);
    expect(m.failGeneration).not.toHaveBeenCalled();
  });

  it("an insert refused by the reel's unique index answers 409 CLIP_BUSY with nothing reserved or started", async () => {
    m.insertGeneration.mockRejectedValue({ code: "23505", message: 'duplicate key value violates unique constraint "generations_one_reel_video_running"' });
    const e = await refusal(start());
    expect(e).toMatchObject({ message: CLIP_BUSY, status: 409 });
    expect(m.reserveCredits).not.toHaveBeenCalled();
    expect(m.trigger).not.toHaveBeenCalled();
    expect(m.failGeneration).not.toHaveBeenCalled();
    expect(m.refundReservation).not.toHaveBeenCalled();
  });

  it("too few credits answers 402 with nothing recorded, reserved or started", async () => {
    m.availableCredits.mockResolvedValue(1);
    const e = await refusal(start());
    expect(e.status).toBe(402);
    expect(e.message).toBe(creditLimitError("short").message);
    expect(m.availableCredits).toHaveBeenCalledWith("org-1");
    expect(m.insertGeneration).not.toHaveBeenCalled();
    expect(m.reserveCredits).not.toHaveBeenCalled();
    expect(m.trigger).not.toHaveBeenCalled();
    expect(m.failGeneration).not.toHaveBeenCalled();
  });

  it("enough credits at the check but a refused reservation (a race) answers 402, fails the run and starts nothing", async () => {
    m.availableCredits.mockResolvedValue(1_000_000);
    m.reserveCredits.mockResolvedValue({ ok: false, reason: "short" });
    const e = await refusal(start());
    expect(e.status).toBe(402);
    expect(m.failGeneration).toHaveBeenCalledWith({ generationId: "gen-1", error: CLIP_FAILED });
    expect(m.refundReservation).toHaveBeenCalledWith({ orgId: "org-1", generationId: "gen-1" });
    expect(m.trigger).not.toHaveBeenCalled();
  });

  it("a task that can't be started fails the run with CLIP_FAILED and refunds it", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.trigger.mockRejectedValue(new Error("trigger down"));
    m.failGeneration.mockRejectedValue(new Error("db down"));
    const e = await refusal(start());
    expect(e).toMatchObject({ message: CLIP_FAILED, status: 502 });
    expect(m.failGeneration).toHaveBeenCalledWith({ generationId: "gen-1", error: CLIP_FAILED });
    expect(m.refundReservation).toHaveBeenCalledWith({ orgId: "org-1", generationId: "gen-1" });
    expect(logged).toHaveBeenCalledTimes(1);
    logged.mockRestore();
  });

  it("refuses a picture that is not this reel's nor this brand's, with nothing recorded", async () => {
    for (const url of ["https://storage.googleapis.com/b/clients/client-2/products/x.jpg", "https://evil.example/x.jpg"]) {
      const e = await refusal(start(body({ modelId: HAPPY_WAN_MODEL_ID, avatar: { kind: "picture", url } })));
      expect(e).toMatchObject({ message: "That can't be used.", status: 400 });
    }
    expect(m.insertGeneration).not.toHaveBeenCalled();
    expect(m.reserveCredits).not.toHaveBeenCalled();
  });

  it("takes a picture of the reel's, or one uploaded under this brand's product pictures, on HappyWan", async () => {
    const upload = "https://storage.googleapis.com/b/clients/client-1/products/me.jpg";
    await start(body({ modelId: HAPPY_WAN_MODEL_ID, shape: "16:9", avatar: { kind: "picture", url: upload } }));
    const g = m.insertGeneration.mock.calls[0][0];
    expect(g.inputsSnapshot.referenceUrls).toEqual([P1, P2, upload]);
    expect(g.inputsSnapshot.clip.avatar).toEqual({ kind: "picture", url: upload });
    expect(g.paramsSnapshot).toMatchObject({ aspect_ratio: "16:9", duration: 18 });
  });

  it("takes the reel's own person on Seedance, as a picture; another reel's is refused", async () => {
    const mine = `https://storage.googleapis.com/b/clients/${CLIENT}/reels/${REEL}/person/p.png`;
    await start(body({ avatar: { kind: "picture", url: mine } }));
    const g = m.insertGeneration.mock.calls[0][0];
    expect(g.inputsSnapshot.referenceUrls).toEqual([P1, P2, mine]);
    expect(g.inputsSnapshot.clip.avatar).toEqual({ kind: "picture", url: mine });
    const theirs = `https://storage.googleapis.com/b/clients/${CLIENT}/reels/another/person/p.png`;
    expect(await refusal(start(body({ avatar: { kind: "picture", url: theirs } })))).toMatchObject({ message: "That can't be used.", status: 400 });
  });

  it("a board longer than Seedance makes answers 409 with nothing recorded", async () => {
    const long = [6, 5, 5, 5, 5, 5].map((s, i) => shot(i + 1, {}, { seconds: s }));
    m.getReelForRun.mockResolvedValue(found({ shots: long }));
    const e = await refusal(start());
    expect(e.status).toBe(409);
    expect(e.message).toBe(CLIP_REFUSALS.tooLong("Seedance 2.5", 30));
    expect(m.insertGeneration).not.toHaveBeenCalled();
    expect(m.failStaleReelVideo).not.toHaveBeenCalled();
  });

  it("Seedance with every picture unticked answers 409; a skipped address that is not the reel's is ignored", async () => {
    const e = await refusal(start(body({ skipped: [P1, P2] })));
    expect(e).toMatchObject({ message: CLIP_REFUSALS.noPicture, status: 409 });
    await start(body({ skipped: [P1, "https://x/other.jpg", "https://x/other2.jpg"] }));
    expect(m.insertGeneration.mock.calls[0][0].inputsSnapshot.clip.skipped).toEqual([P1]);
  });

  it("a photo on Seedance answers 400", async () => {
    const e = await refusal(start(body({ avatar: { kind: "picture", url: P1 } })));
    expect(e).toMatchObject({ message: SEEDANCE_NO_PHOTO, status: 400 });
    m.getAvatar.mockResolvedValue(makeAvatar({ id: AVATAR, clientId: CLIENT })); // an uploaded front: a real person
    expect(await refusal(start())).toMatchObject({ message: SEEDANCE_NO_PHOTO, status: 400 });
    expect(m.insertGeneration).not.toHaveBeenCalled();
  });

  it("a brand avatar with no front, archived, or not found answers 400", async () => {
    for (const a of [makeAvatar({ id: AVATAR, front: null }), makeAvatar({ id: AVATAR, archivedAt: "2026-12-01T00:00:00Z" }), null]) {
      m.getAvatar.mockResolvedValue(a);
      expect(await refusal(start())).toMatchObject({ message: "That can't be used.", status: 400 });
    }
    expect(m.getAvatar).toHaveBeenCalledWith(CLIENT, AVATAR);
    expect(m.insertGeneration).not.toHaveBeenCalled();
  });

  it("a reel that is missing or another brand's answers 404", async () => {
    m.getReelForRun.mockResolvedValue(null);
    expect((await refusal(start())).status).toBe(404);
    m.getReelForRun.mockResolvedValue(found({ clientId: "client-2" }));
    expect((await refusal(start())).status).toBe(404);
    expect(m.insertGeneration).not.toHaveBeenCalled();
  });

  it("a run of the reel still going past CLIP_STUCK_MS is failed and refunded before the new one is recorded", async () => {
    m.failStaleReelVideo.mockResolvedValue({ generationId: "gen-old", orgId: "org-1" });
    await start();
    expect(m.failStaleReelVideo).toHaveBeenCalledWith(REEL);
    expect(m.refundReservation).toHaveBeenCalledWith({ orgId: "org-1", generationId: "gen-old" });
    expect(m.refundReservation.mock.invocationCallOrder[0]).toBeLessThan(m.insertGeneration.mock.invocationCallOrder[0]);
    expect(m.refundReservation).toHaveBeenCalledTimes(1);
  });

  it("a test clip (mock) is never rewritten: it goes straight to video-generate", async () => {
    await startClip({ orgId: "org-1", clientId: CLIENT, reelId: REEL, userId: "user-1", userEmail: null, body: body(), mock: true }, { trigger: m.trigger as never });
    expect(m.trigger).toHaveBeenCalledTimes(1);
    expect(m.trigger.mock.calls[0][0]).toBe("video-generate");
    expect(m.trigger.mock.calls[0][1].mockMode).toBe(true);
    expect(m.insertGeneration.mock.calls[0][0].inputsSnapshot.steps).toBeUndefined();
  });

  it("Happy Wan is sent the builder's prompt as it is today: video-generate, no rewrite, no steps", async () => {
    await start(body({ modelId: HAPPY_WAN_MODEL_ID }));
    const g = m.insertGeneration.mock.calls[0][0];
    expect(m.trigger).toHaveBeenCalledTimes(1);
    expect(m.trigger).toHaveBeenCalledWith("video-generate", {
      generationId: "gen-1", modelId: HAPPY_WAN_MODEL_ID, prompt: g.inputsSnapshot.prompt, referenceUrls: g.inputsSnapshot.referenceUrls,
      params: g.paramsSnapshot, mockMode: false,
    });
    expect(Object.keys(g.inputsSnapshot).sort()).toEqual(["clip", "prompt", "referenceUrls", "sheet"]);
  });
});

describe("startClip: pictures the model can't take", () => {
  const COPY = "https://storage.googleapis.com/b/copy/p1.jpg";

  it("sends the made-ready pictures to the model, and keeps the reel's own pictures on the clip", async () => {
    const sendable = vi.fn(async (urls: readonly string[]) => urls.map((u) => (u === P1 ? COPY : u)));
    await startClip({ orgId: "org-1", clientId: CLIENT, reelId: REEL, userId: "user-1", userEmail: null, body: body({ skipped: [P2] }) }, { trigger: m.trigger as never, sendable });
    expect(sendable).toHaveBeenCalledWith([P1, FRONT], CLIENT);
    const g = m.insertGeneration.mock.calls[0][0];
    expect(g.inputsSnapshot.referenceUrls).toEqual([COPY, FRONT]);
    expect(g.inputsSnapshot.clip.pictures).toEqual([P1]);
    expect(m.trigger.mock.calls[0][1].referenceUrls).toEqual([COPY, FRONT]);
  });

  it("a picture that can't be made ready refuses the press: nothing recorded, nothing reserved", async () => {
    const sendable = vi.fn(async () => { throw new ClipRefused("A product picture couldn't be prepared for the clip. Try again, or untick it.", 502); });
    const e = await refusal(startClip({ orgId: "org-1", clientId: CLIENT, reelId: REEL, userId: "user-1", userEmail: null, body: body() }, { trigger: m.trigger as never, sendable }));
    expect(e.status).toBe(502);
    expect(m.insertGeneration).not.toHaveBeenCalled();
    expect(m.reserveCredits).not.toHaveBeenCalled();
    expect(m.trigger).not.toHaveBeenCalled();
  });
});

describe("startClip: the storyboard sheet (D745)", () => {
  const SHEET = "https://storage.googleapis.com/b/clients/client-1/reels/r/sheets/sheet.jpg";
  const sketchUrl = (n: number) => `https://x/sketch-${n}.png`;
  const drawn = (n: number) => shot(n, { sketch: { status: "ready", url: sketchUrl(n), error: null } });
  const board = [1, 2, 3, 4, 5, 6].map(drawn);
  const sheet = vi.fn();
  const press = (b: MakeClipBody = body(), mock?: boolean) =>
    startClip({ orgId: "org-1", clientId: CLIENT, reelId: REEL, userId: "user-1", userEmail: null, body: b, mock }, { trigger: m.trigger as never, sheet });
  const inputs = (call = 0) => m.insertGeneration.mock.calls[call][0].inputsSnapshot;

  beforeEach(() => {
    sheet.mockReset().mockResolvedValue(SHEET);
    m.getReelForRun.mockResolvedValue(found({ shots: board }));
  });

  it("a ready upright board: the sheet is made once, sent first, and named in the prompt", async () => {
    await press(body({ modelId: HAPPY_WAN_MODEL_ID }));
    expect(sheet).toHaveBeenCalledTimes(1);
    expect(sheet.mock.calls[0][0]).toMatchObject({
      urls: [1, 2, 3, 4, 5, 6].map(sketchUrl), grid: { panels: 6, across: 3, down: 2 }, clientId: CLIENT, reelId: REEL,
    });
    expect(inputs().referenceUrls).toEqual([SHEET, P1, P2, FRONT]);
    expect(inputs().prompt).toContain("Image 1 is the storyboard of this reel");
    expect(inputs().prompt).toContain("Image 2 and Image 3 show the product");
    expect(inputs().prompt).toContain("Image 4 is the person on screen");
    expect(inputs().sheet).toEqual({ sent: true });
    expect(inputs().clip.pictures).toEqual([P1, P2]); // the product's only

    const [task, sent] = m.trigger.mock.calls[0];
    expect(task).toBe("video-generate");
    expect(sent.referenceUrls).toEqual([SHEET, P1, P2, FRONT]);
    expect(sent.prompt).toBe(inputs().prompt);
    expect(sent).not.toHaveProperty("withoutFirst"); // D749: a refused sheet is never sent again by itself
  });

  it("Seedance with a sheet: the rewrite task is started with the sheet first among its pictures", async () => {
    await press();
    const [task, sent] = m.trigger.mock.calls[0];
    expect(task).toBe("template-reel-clip-prompt");
    expect(sent.referenceUrls).toEqual([SHEET, P1, P2, FRONT]);
    expect(sent.prompt).toContain("@Image 1 is the storyboard of this reel");
    expect(sent.prompt).toContain("@Image 4 shows the person on screen");
    expect(sent).not.toHaveProperty("withoutFirst");
  });

  it("with nobody on screen, the sheet is not counted among the product's pictures", async () => {
    m.getReelForRun.mockResolvedValue(found({ shots: board, onScreen: "hands" }));
    await press(body({ avatar: null }));
    expect(inputs().referenceUrls).toEqual([SHEET, P1, P2]);
    expect(inputs().clip.pictures).toEqual([P1, P2]);
    expect(inputs().prompt).toContain("@Image 2 and @Image 3 are pictures of one and the same product");
    expect(inputs().prompt).not.toContain("@Image 4");
  });

  it("after a clip that failed with the sheet, the next one goes without it and says why (D749)", async () => {
    const failed = { status: "failed", sent: { sheetAt: 0 } };
    for (const modelId of [SEEDANCE_MODEL_ID, HAPPY_WAN_MODEL_ID] as const) {
      m.insertGeneration.mockClear();
      m.trigger.mockClear();
      sheet.mockClear();
      m.getReelForRun.mockResolvedValue(found({ shots: board, clips: [failed] as never }));
      await press(body({ modelId }));
      expect(sheet).not.toHaveBeenCalled();
      expect(inputs().sheet).toEqual({ sent: false, miss: "lastFailed" });
      expect(inputs().referenceUrls).toEqual([P1, P2, FRONT]);
      expect(inputs().prompt).not.toContain("storyboard");
    }
  });
  it("a clip that failed without the sheet, or one that is ready, does not hold the next one's sheet back", async () => {
    for (const last of [{ status: "failed", sent: { sheetAt: null } }, { status: "failed", sent: null }, { status: "ready", sent: { sheetAt: 0 } }]) {
      m.insertGeneration.mockClear();
      m.getReelForRun.mockResolvedValue(found({ shots: board, clips: [last] as never }));
      await press(body({ modelId: HAPPY_WAN_MODEL_ID }));
      expect(inputs().sheet).toEqual({ sent: true });
    }
  });

  it("the sheet goes through the same readying as the other pictures", async () => {
    const copy = "https://storage.googleapis.com/b/copy/p1.jpg";
    const sendable = vi.fn(async (urls: readonly string[]) => urls.map((u) => (u === P1 ? copy : u)));
    await startClip({ orgId: "org-1", clientId: CLIENT, reelId: REEL, userId: "user-1", userEmail: null, body: body() }, { trigger: m.trigger as never, sheet, sendable });
    expect(sendable).toHaveBeenCalledWith([SHEET, P1, P2, FRONT], CLIENT);
    expect(m.trigger.mock.calls[0][1].referenceUrls).toEqual([SHEET, copy, P2, FRONT]);
  });

  it("the sheet is made at the clip's own size", async () => {
    await press(); // no resolution asked for: made at 1080p
    await press(body({ resolution: "720p" }));
    await press(body({ resolution: "480p" }));
    expect(sheet.mock.calls.map(([a]) => a.size)).toEqual([
      { width: 1080, height: 1920 }, { width: 720, height: 1280 }, { width: 480, height: 854 },
    ]);
  });

  it("a sketch still being drawn: the clip is made, no sheet, miss 'missing'", async () => {
    const drawing = shot(6, { sketch: { status: "drawing", url: null, error: null } });
    m.getReelForRun.mockResolvedValue(found({ shots: [...board.slice(0, 5), drawing] }));
    expect(await press()).toEqual({ clipId: "gen-1" });
    expect(sheet).not.toHaveBeenCalled();
    expect(inputs().sheet).toEqual({ sent: false, miss: "missing" });
    expect(inputs().referenceUrls).toEqual([P1, P2, FRONT]);
    expect(m.trigger.mock.calls[0][1]).not.toHaveProperty("withoutFirst");
  });

  it("a wide clip: no sheet, miss 'wide'", async () => {
    await press(body({ shape: "16:9" }));
    expect(sheet).not.toHaveBeenCalled();
    expect(inputs().sheet).toEqual({ sent: false, miss: "wide" });
    expect(inputs().referenceUrls).toEqual([P1, P2, FRONT]);
  });

  it("the sheet could not be made: the clip is made, miss 'failed', prompt and pictures exactly as without a sheet", async () => {
    sheet.mockResolvedValue(null);
    await press();
    m.getReelForRun.mockResolvedValue(found()); // the same board, with no sketches
    await press();
    expect(sheet).toHaveBeenCalledTimes(1);
    expect(inputs(0).sheet).toEqual({ sent: false, miss: "failed" });
    expect(inputs(0).prompt).toBe(inputs(1).prompt);
    expect(inputs(0).referenceUrls).toEqual(inputs(1).referenceUrls);
    expect(m.trigger.mock.calls[0][1]).toEqual(m.trigger.mock.calls[1][1]);
    expect(m.trigger.mock.calls[0][1]).not.toHaveProperty("withoutFirst");
  });

  it("no room: a model whose limit is already reached gets no sheet, and no picture is dropped; one more place and it goes", async () => {
    const caps = catalog.models.find((x) => x.id === SEEDANCE_MODEL_ID)!.capabilities;
    const taking = (n: number) => withModel(catalog, SEEDANCE_MODEL_ID, {
      capabilities: { ...caps, imageInputs: { ...(caps.imageInputs as object), maxReferenceImages: n } },
    });
    m.getAiCatalog.mockResolvedValue(taking(3));
    await press();
    expect(sheet).not.toHaveBeenCalled();
    expect(inputs(0).sheet).toEqual({ sent: false, miss: "noRoom" });
    expect(inputs(0).referenceUrls).toEqual([P1, P2, FRONT]);
    m.getAiCatalog.mockResolvedValue(taking(4));
    await press();
    expect(inputs(1).referenceUrls).toEqual([SHEET, P1, P2, FRONT]);
  });

  it("the price is the same with and without a sheet", async () => {
    await press();
    sheet.mockResolvedValue(null);
    await press();
    expect(vi.mocked(clipPrice).mock.calls.map((c) => c[1].images)).toEqual([3, 3]); // two pictures and the avatar
    expect(m.reserveCredits.mock.calls[0][2]).toBe(m.reserveCredits.mock.calls[1][2]);
  });

  it("a refused press makes no sheet", async () => {
    m.getReelForRun.mockResolvedValue(found({ shots: board, status: "writing" }));
    expect((await refusal(press())).status).toBe(409);
    m.getReelForRun.mockResolvedValue(found({ shots: board }));
    m.availableCredits.mockResolvedValue(1);
    expect((await refusal(press())).status).toBe(402);
    expect(sheet).not.toHaveBeenCalled();
  });

  it("a test clip gets its sheet too, and is still never rewritten", async () => {
    await press(body(), true);
    expect(sheet).toHaveBeenCalledTimes(1);
    const [task, sent] = m.trigger.mock.calls[0];
    expect(task).toBe("video-generate");
    expect(sent.mockMode).toBe(true);
    expect(sent.referenceUrls[0]).toBe(SHEET);
    expect(inputs().sheet).toEqual({ sent: true });
    expect(inputs().steps).toBeUndefined();
  });
});
