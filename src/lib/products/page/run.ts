import "server-only";
import { randomUUID } from "node:crypto";
import { readApifyDataset, runApifyActor } from "@/lib/asset-import/apify";
import { failJob, getJob, setJobPhase, startJob, succeedJob } from "@/lib/jobs/db";
import { uploadProductPicture } from "@/lib/storage";
import { contentTypeForExt } from "@/lib/storage/paths";
import {
  PAGE_FAILED, PAGE_NO_PICTURES, PAGE_PICTURES_BUDGET_MS, PAGE_PICTURES_MAX, PAGE_PICTURE_MIN_SIDE, PAGE_PICTURE_TIMEOUT_MS, PAGE_PLAIN_MAX_BYTES, PAGE_READ_BUDGET_MS, PAGE_STEPS, PAGE_TEXT_MAX,
  PRODUCT_PAGE_ACTOR, PRODUCT_PICTURE_MAX_SIZE,
} from "../constants";
import { candidatePictures, type Candidate } from "./pictures";
import { fetchPublic, type Lookup } from "./public-fetch";
import type { PageJobInput, PagePicture, PageRead } from "./types";

// Reads one product page into its words and its pictures (D685). The crawler opens the page in a
// browser and returns its words; the page is also asked for plainly, because that copy names the
// gallery pictures the crawler's copy leaves out. Each picture is copied into this app's storage
// here, so the screen never shows, and a product never keeps, an address on the shop's site.

type Measured = { width: number; height: number; format: string };
export type PageReadDeps = {
  fetchImpl?: typeof fetch;
  lookup?: Lookup;
  runActor?: typeof runApifyActor;
  readDataset?: typeof readApifyDataset;
  /** A picture's size and format, or null when the bytes are not a picture. */
  measure?: (bytes: Buffer) => Promise<Measured | null>;
  /** The time, for the limit on bringing pictures in. */
  now?: () => number;
};

const AT_ONCE = 4;
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const EXT_BY_FORMAT: Record<string, string> = { jpeg: "jpg", png: "png", webp: "webp", avif: "avif" };

async function measureWithSharp(bytes: Buffer): Promise<Measured | null> {
  try {
    const sharp = (await import("sharp")).default;
    const meta = await sharp(bytes).metadata();
    if (!meta.width || !meta.height || !meta.format) return null;
    // sharp names an avif file by its container.
    const format = meta.format === "heif" && meta.compression === "av1" ? "avif" : meta.format;
    return { width: meta.width, height: meta.height, format };
  } catch {
    return null;
  }
}

type CrawledPage = { markdown?: unknown; text?: unknown; html?: unknown; metadata?: { title?: unknown; openGraph?: unknown; jsonLd?: unknown } };

const str = (v: unknown) => (typeof v === "string" ? v : "");
const present = <T>(v: T | null): v is T => v !== null;
/** The page's Open Graph tags, keeping only the ones that are a name and a value. */
function openGraphOf(v: unknown): Array<{ property: string; content: string }> {
  if (!Array.isArray(v)) return [];
  return v.flatMap((t) => (t && typeof t.property === "string" && typeof t.content === "string" ? [{ property: t.property, content: t.content }] : []));
}

export async function runProductPageRead(jobId: string, deps: PageReadDeps = {}): Promise<PageRead | null> {
  const job = await getJob<PageJobInput>(jobId);
  // Only a queued job is read: a second delivery of the same run must not pay for the page twice.
  if (!job || job.status !== "queued") return null;
  const { fetchImpl, lookup, runActor = runApifyActor, readDataset = readApifyDataset, measure = measureWithSharp, now = Date.now } = deps;
  const { clientId, url } = job.input;
  try {
    await startJob(jobId, PAGE_STEPS[0].now);
    const token = process.env.APIFY_TOKEN;
    if (!token) throw new Error("APIFY_TOKEN is not set.");

    const [{ run }, plainHtml] = await Promise.all([
      runActor(
        PRODUCT_PAGE_ACTOR,
        {
          startUrls: [{ url }], maxCrawlPages: 1, maxCrawlDepth: 0, crawlerType: "playwright:adaptive",
          saveMarkdown: true, saveHtml: true, htmlTransformer: "none", removeCookieWarnings: true,
        },
        {
          token, deadlineMs: PAGE_READ_BUDGET_MS,
          recordFor: { orgId: job.org_id, clientId, userId: job.created_by },
          startError: (s) => `Apify could not read the page (HTTP ${s}).`,
        },
      ),
      fetchPublic(url, { fetchImpl, lookup, maxBytes: PAGE_PLAIN_MAX_BYTES, timeoutMs: 15_000, headers: { "User-Agent": BROWSER } })
        .then((r) => r.bytes.toString("utf8"))
        .catch(() => ""),
    ]);

    await setJobPhase(jobId, PAGE_STEPS[1].now);
    const rows = await readDataset(run, { token, error: (s) => `Apify could not return the page (HTTP ${s}).` });
    const item = (rows[0] ?? null) as CrawledPage | null;
    const text = (str(item?.markdown).trim() ? str(item?.markdown) : str(item?.text)).trim().slice(0, PAGE_TEXT_MAX);
    if (!item || !text) throw new Error("The page came back with no words.");
    const title = str(item.metadata?.title);

    await setJobPhase(jobId, PAGE_STEPS[2].now);
    const candidates = candidatePictures({ pageUrl: url, html: str(item.html), plainHtml, openGraph: openGraphOf(item.metadata?.openGraph), jsonLd: Array.isArray(item.metadata?.jsonLd) ? item.metadata.jsonLd : [] });
    const pictures = await bringIn(candidates, clientId, { fetchImpl, lookup, measure, now });

    const read: PageRead = { url, title, text, pictures };
    await succeedJob(jobId, read, pictures.length ? "Pictures ready" : PAGE_NO_PICTURES);
    return read;
  } catch (error) {
    console.error("[product-page-read] failed", { jobId, error });
    await failJob(jobId, PAGE_FAILED);
    return null;
  }
}

/** Copies the page's pictures into storage, in the order given, until PAGE_PICTURES_MAX are kept or
 *  PAGE_PICTURES_BUDGET_MS has gone: a slow picture host costs some pictures, never the page's words.
 *  A picture that can't be fetched, is not a picture, is too small or can't be stored is skipped. */
async function bringIn(
  candidates: Candidate[], clientId: string,
  deps: { fetchImpl?: typeof fetch; lookup?: Lookup; measure: (bytes: Buffer) => Promise<Measured | null>; now: () => number },
): Promise<PagePicture[]> {
  const kept: PagePicture[] = [];
  const until = deps.now() + PAGE_PICTURES_BUDGET_MS;
  for (let at = 0; at < candidates.length && kept.length < PAGE_PICTURES_MAX && deps.now() < until; at += AT_ONCE) {
    const fetched = await Promise.all(candidates.slice(at, at + AT_ONCE).map(async (c) => {
      try {
        const { bytes } = await fetchPublic(c.url, { fetchImpl: deps.fetchImpl, lookup: deps.lookup, maxBytes: PRODUCT_PICTURE_MAX_SIZE, timeoutMs: PAGE_PICTURE_TIMEOUT_MS });
        const m = await deps.measure(bytes);
        const ext = m ? EXT_BY_FORMAT[m.format] : undefined;
        if (!m || !ext || m.width < PAGE_PICTURE_MIN_SIDE || m.height < PAGE_PICTURE_MIN_SIDE) return null;
        return { bytes, ext, gallery: c.gallery };
      } catch {
        return null;
      }
    }));
    // Only as many as there is still room for are stored, so nothing is stored and then not offered.
    const good = fetched.filter(present).slice(0, PAGE_PICTURES_MAX - kept.length);
    const stored = await Promise.all(good.map(async (g): Promise<PagePicture | null> => {
      try {
        return { url: await uploadProductPicture({ clientId, id: randomUUID(), ext: g.ext, body: g.bytes, contentType: contentTypeForExt(g.ext) }), gallery: g.gallery };
      } catch {
        return null;
      }
    }));
    kept.push(...stored.filter(present));
  }
  return kept;
}
