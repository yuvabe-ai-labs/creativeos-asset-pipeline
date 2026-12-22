import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ getJob: vi.fn(), startJob: vi.fn(), setJobPhase: vi.fn(), succeedJob: vi.fn(), failJob: vi.fn(), upload: vi.fn() }));
vi.mock("@/lib/jobs/db", () => ({ getJob: m.getJob, startJob: m.startJob, setJobPhase: m.setJobPhase, succeedJob: m.succeedJob, failJob: m.failJob }));
vi.mock("@/lib/storage", () => ({ uploadProductPicture: m.upload }));
vi.mock("@/lib/asset-import/apify", () => ({ runApifyActor: vi.fn(), readApifyDataset: vi.fn() }));

import { runProductPageRead } from "../run";

const STORAGE = "https://storage.example/clients/c1/products";
const PAGE = "https://www.shop.example/product/night-cream-17";
const FAILED = "Couldn't read that page. Add pictures instead.";
const NO_PICTURES = "No pictures found on that page. Its words will still be used.";
const gallery = (n: number, size = 750) => `https://media6.shop-cdn.example/tr:h-${size},w-${size}/static/img/product/403722/night-cream_${n}_display_17${n}.jpg`;
const other = (n: number) => `https://media4.shop-cdn.example/reviews/${n}/photo${n}.jpg`;
const imgs = (urls: string[]) => urls.map((u) => `<img src="${u}">`).join("");
const plainWith = (count: number) => `<script>{"images":[${Array.from({ length: count }, (_, i) => `"${gallery(i + 1).replace(/\//g, "\\/")}"`).join(",")}]}</script>`;
const item = (over: Record<string, unknown> = {}) => ({
  url: PAGE, markdown: "# DERMDOC 2% Kojic Acid Night Cream\nHelps target dark spots.", text: "plain text",
  html: imgs([gallery(1, 235), gallery(1), ...[1, 2, 3, 4, 5].map(other)]),
  metadata: { title: "DERMDOC Night Cream", openGraph: [{ property: "og:image", content: gallery(1) }], jsonLd: [] },
  ...over,
});

/** Stand-ins for everything outside: the crawler, the plain page, the picture downloads, the measuring. */
function depsFor({ row = item(), plain = plainWith(10), measure }: { row?: unknown; plain?: string | null; measure?: (url: string) => { width: number; height: number; format: string } | null } = {}) {
  const asked: string[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input) => {
    const href = String(input);
    asked.push(href);
    if (href === PAGE) {
      if (plain === null) throw new Error("the shop refused");
      return new Response(plain, { status: 200, headers: { "content-type": "text/html" } });
    }
    return new Response(`IMG ${href}`, { status: 200, headers: { "content-type": "image/jpeg" } });
  });
  const runActor = vi.fn(async () => ({ run: { id: "run-1", status: "SUCCEEDED", defaultDatasetId: "ds-1" }, finished: true }));
  const readDataset = vi.fn(async () => (row ? [row] : []));
  return {
    asked, runActor, readDataset, fetchImpl,
    lookup: async (host: string) => (host === "inner.shop.example" ? ["10.0.0.9"] : ["93.184.216.34"]),
    now: undefined as (() => number) | undefined,
    measure: vi.fn(async (bytes: Buffer) => (measure ? measure(bytes.toString().slice(4)) : { width: 800, height: 800, format: "jpeg" })),
  };
}

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  m.getJob.mockResolvedValue({ id: "j1", status: "queued", org_id: "org-1", created_by: "user-1", input: { clientId: "c1", url: PAGE } });
  m.upload.mockImplementation(async ({ id, ext }: { id: string; ext: string }) => `${STORAGE}/${id}.${ext}`);
  process.env.APIFY_TOKEN = "test-token";
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("runProductPageRead", () => {
  it("stores the page's words, and its pictures gallery first, each copied into storage", async () => {
    const deps = depsFor();
    const read = await runProductPageRead("j1", deps);
    expect(read!.pictures).toHaveLength(15); // ten gallery pictures and five others
    expect(read!.pictures.slice(0, 10).every((p) => p.gallery)).toBe(true);
    expect(read!.pictures.slice(10).some((p) => p.gallery)).toBe(false);
    expect(read!.pictures.every((p) => p.url.startsWith(STORAGE) && p.url.endsWith(".jpg"))).toBe(true);
    expect(m.upload.mock.calls[0][0]).toMatchObject({ clientId: "c1", ext: "jpg", contentType: "image/jpeg" });
    expect(read).toMatchObject({ url: PAGE, title: "DERMDOC Night Cream" });
    expect(m.succeedJob).toHaveBeenCalledWith("j1", expect.objectContaining({ text: expect.stringContaining("Kojic Acid") }), "Pictures ready");
    expect(m.failJob).not.toHaveBeenCalled();
  });
  it("asks the crawler for the one page, following no links, and records the cost against the client", async () => {
    const deps = depsFor();
    await runProductPageRead("j1", deps);
    const [actor, input, opts] = deps.runActor.mock.calls[0] as unknown as [string, Record<string, unknown>, Record<string, unknown>];
    expect(actor).toBe("apify~website-content-crawler");
    expect(input).toMatchObject({ startUrls: [{ url: PAGE }], maxCrawlPages: 1, maxCrawlDepth: 0, saveMarkdown: true, saveHtml: true, htmlTransformer: "none" });
    expect(opts).toMatchObject({ token: "test-token", deadlineMs: 120_000, recordFor: { orgId: "org-1", clientId: "c1", userId: "user-1" } });
  });
  it("moves the job's line through its three steps", async () => {
    await runProductPageRead("j1", depsFor());
    expect(m.startJob).toHaveBeenCalledWith("j1", "Opening the page…");
    expect(m.setJobPhase.mock.calls.map((c) => c[1])).toEqual(["Reading the page…", "Bringing in the pictures…"]);
  });
  it("offers 20 at most, and never drops a gallery picture for another", async () => {
    const deps = depsFor({ row: item({ html: imgs([gallery(1), ...Array.from({ length: 30 }, (_, i) => other(i + 1))]) }), plain: plainWith(12) });
    const read = await runProductPageRead("j1", deps);
    expect(read!.pictures).toHaveLength(20);
    expect(read!.pictures.filter((p) => p.gallery)).toHaveLength(12);
    expect(read!.pictures.slice(0, 12).every((p) => p.gallery)).toBe(true);
  });
  it("skips a picture that is too small, is not a picture, or can't be fetched, and keeps the rest", async () => {
    const deps = depsFor({ measure: (url) => (url === other(1) ? { width: 150, height: 900, format: "jpeg" } : url === other(2) ? null : url === other(3) ? { width: 900, height: 900, format: "bmp" } : { width: 900, height: 900, format: "webp" }) });
    m.upload.mockImplementation(async ({ id, ext }: { id: string; ext: string }) => {
      if (m.upload.mock.calls.length === 1) throw new Error("storage hiccup");
      return `${STORAGE}/${id}.${ext}`;
    });
    const read = await runProductPageRead("j1", deps);
    expect(read!.pictures).toHaveLength(11); // 15, less three bad ones and the one storage refused
    expect(read!.pictures.every((p) => p.url.endsWith(".webp"))).toBe(true);
    expect(m.succeedJob).toHaveBeenCalled();
  });
  it("never asks for a picture at an address inside the network", async () => {
    const inner = "https://inner.shop.example/admin/secret.jpg";
    const deps = depsFor({ row: item({ html: imgs([gallery(1), inner, "http://plain.shop.example/a.jpg"]) }), plain: "" });
    const read = await runProductPageRead("j1", deps);
    expect(deps.asked).not.toContain(inner);
    expect(deps.asked.some((a) => a.startsWith("http://"))).toBe(false);
    expect(read!.pictures).toHaveLength(1);
  });
  it("succeeds with no pictures, says so, and still keeps the words", async () => {
    const deps = depsFor({ row: item({ html: "", metadata: { title: "T", openGraph: [], jsonLd: [] } }), plain: "" });
    const read = await runProductPageRead("j1", deps);
    expect(read).toMatchObject({ pictures: [], text: expect.stringContaining("Kojic Acid") });
    expect(m.succeedJob).toHaveBeenCalledWith("j1", expect.objectContaining({ pictures: [] }), NO_PICTURES);
  });
  it("still reads the page when the plain request fails", async () => {
    const read = await runProductPageRead("j1", depsFor({ plain: null }));
    expect(read!.pictures).toHaveLength(6); // what the crawler's copy names: one gallery picture and five others
    expect(m.failJob).not.toHaveBeenCalled();
  });
  it("uses the page's text when it has no markdown, cut to 40,000 characters", async () => {
    const read = await runProductPageRead("j1", depsFor({ row: item({ markdown: undefined, text: "y".repeat(50_000) }) }));
    expect(read!.text).toHaveLength(40_000);
  });
  it("fails with one sentence when the page has no words, nothing came back, or the crawler throws", async () => {
    expect(await runProductPageRead("j1", depsFor({ row: item({ markdown: "", text: " " }) }))).toBeNull();
    expect(await runProductPageRead("j1", depsFor({ row: null }))).toBeNull();
    const broken = depsFor();
    broken.runActor.mockRejectedValue(new Error("Apify could not read the page (HTTP 402)."));
    expect(await runProductPageRead("j1", broken)).toBeNull();
    expect(m.failJob).toHaveBeenCalledTimes(3);
    expect(m.failJob).toHaveBeenCalledWith("j1", FAILED);
    expect(m.succeedJob).not.toHaveBeenCalled();
  });
  it("fails, without calling the crawler, when the token is missing", async () => {
    delete process.env.APIFY_TOKEN;
    const deps = depsFor();
    expect(await runProductPageRead("j1", deps)).toBeNull();
    expect(deps.runActor).not.toHaveBeenCalled();
    expect(m.failJob).toHaveBeenCalledWith("j1", FAILED);
  });
  it("reads only a queued job, paying for nothing otherwise", async () => {
    for (const status of ["running", "failed", "succeeded"]) {
      m.getJob.mockResolvedValue({ id: "j1", status, org_id: "org-1", created_by: "user-1", input: { clientId: "c1", url: PAGE } });
      const deps = depsFor();
      expect(await runProductPageRead("j1", deps)).toBeNull();
      expect(deps.runActor).not.toHaveBeenCalled();
    }
    m.getJob.mockResolvedValue(null);
    expect(await runProductPageRead("nope", depsFor())).toBeNull();
    expect(m.startJob).not.toHaveBeenCalled();
  });
  it("stops bringing pictures in when its time is up, and succeeds with the ones it has (final review 6)", async () => {
    const deps = depsFor();
    let clock = 0;
    deps.now = () => clock;
    deps.measure.mockImplementation(async () => { clock += 30_000; return { width: 800, height: 800, format: "jpeg" }; }); // every picture is slow
    const read = await runProductPageRead("j1", deps);
    expect(read!.pictures).toHaveLength(4); // the first four, fetched together, took the whole 90 s
    expect(read!.pictures.every((p) => p.gallery)).toBe(true);
    expect(m.succeedJob).toHaveBeenCalledWith("j1", expect.objectContaining({ text: expect.stringContaining("Kojic Acid") }), "Pictures ready");
    expect(m.failJob).not.toHaveBeenCalled();
  });
});
