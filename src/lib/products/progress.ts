import { JOB_LIVE_STATUSES, JOB_STOPPED_MESSAGE, type JobStatus } from "@/lib/jobs/types";
import { PAGE_FAILED, PRODUCT_PAGE_JOB_KIND, PRODUCT_READ_JOB_KIND, READ_FAILED, templatePath } from "./constants";

// A product that is being added, for the Reels list: its page is being read, its details are being
// filled in, or both are done and nobody has saved it yet. Until it is saved a product is only two
// background jobs that the Add product screen's address points at; this reads them into a row, so
// the work can be found again. Pure: the browser and the server share it.

/** What the list reads of a job: never its result (a page read's result holds the page's words). */
export type ProductJob = {
  id: string; client_id: string | null; kind: string; status: JobStatus; phase_message: string | null; error: string | null;
  input: unknown; created_by: string | null; created_at: string; updated_at: string;
};
/** A saved product: its link, the page read it came with, and when it was added. */
export type SavedPage = { client_id: string; page_url: string | null; page_job_id: string | null; created_at: string };

export type ProductInProgress = {
  /** The page read's id. */
  id: string; clientId: string; clientName: string; clientSlug: string;
  /** The pasted link, as a person would say it. */
  title: string;
  group: "working" | "needs_you";
  /** What is being done, what failed, or what the person has to do. */
  label: string; failed: boolean; startedBy: string | null;
  /** The Add product screen at this read. */
  href: string; createdAt: string;
};

/** A read nobody saved is listed for a day. */
export const PRODUCT_PROGRESS_WINDOW_MS = 24 * 60 * 60 * 1000;
/** A read's two budgets are 2 minutes and 90 seconds: one still live after this has stopped. */
export const PRODUCT_PROGRESS_STUCK_MS = 10 * 60 * 1000;
export const PRODUCT_READY_LABEL = "Finish adding the product";
export const PRODUCTS_POLL_MS = 4000;
export const PRODUCTS_IN_PROGRESS_FAILED = "Could not load the products being added.";

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const field = (input: unknown, key: string): string => (input && typeof input === "object" ? str((input as Record<string, unknown>)[key]) : "");

/** "shop.example.com/products/night-cream": the site and the path, without "https://", "www." or the query. */
export function linkTitle(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}`;
  } catch {
    return url;
  }
}

type Stand = Pick<ProductInProgress, "group" | "label" | "failed">;
const working = (label: string): Stand => ({ group: "working", label, failed: false });
const broken = (label: string): Stand => ({ group: "needs_you", label, failed: true });

/** Where one job stands: null when it finished well. */
function standOf(job: ProductJob, now: number, words: { live: string; failed: string }): Stand | null {
  if (job.status === "succeeded") return null;
  if (job.status === "failed") return broken(job.error ?? words.failed);
  if (JOB_LIVE_STATUSES.has(job.status) && now - Date.parse(job.updated_at) > PRODUCT_PROGRESS_STUCK_MS) return broken(JOB_STOPPED_MESSAGE);
  return working(job.phase_message || words.live);
}

/** The rows, newest first. `jobs` are the brands' page reads and detail readings, newest first;
 *  `saved` every product of those brands.
 *
 *  A read is no longer "a product being added" when a product holds it or its link, when a newer
 *  read of the brand replaced it (Get pictures pressed again on the same screen), when it was
 *  started from a saved product's screen, or when it failed and the brand has added a product
 *  since: a read that fails is saved with nothing, so the product added after it (from pictures)
 *  is taken to be the one it was for. */
export function productsInProgress(args: {
  jobs: readonly ProductJob[]; saved: readonly SavedPage[];
  brands: ReadonlyMap<string, { name: string; slug: string }>; names: ReadonlyMap<string, string>; now: number;
}): ProductInProgress[] {
  const { jobs, saved, brands, names, now } = args;
  const savedReads = new Set(saved.flatMap((p) => (p.page_job_id ? [p.page_job_id] : [])));
  const savedLinks = new Set(saved.flatMap((p) => (p.page_url ? [`${p.client_id}|${p.page_url}`] : [])));
  const lastAdded = new Map<string, number>(); // by brand: when its newest product was added
  for (const p of saved) lastAdded.set(p.client_id, Math.max(lastAdded.get(p.client_id) ?? 0, Date.parse(p.created_at)));
  const readingOf = new Map<string, ProductJob>(); // the newest reading of each page's details
  const replaced = new Set<string>(); // reads a newer read of the same brand took the place of
  for (const job of jobs) {
    const pageId = job.kind === PRODUCT_READ_JOB_KIND ? field(job.input, "pageJobId") : "";
    if (pageId && !readingOf.has(pageId)) readingOf.set(pageId, job);
    const old = job.kind === PRODUCT_PAGE_JOB_KIND ? field(job.input, "replaces") : "";
    if (old) replaced.add(`${job.client_id}|${old}`);
  }

  const seen = new Set<string>();
  const rows: ProductInProgress[] = [];
  for (const job of jobs) {
    if (job.kind !== PRODUCT_PAGE_JOB_KIND || !job.client_id) continue;
    const brand = brands.get(job.client_id);
    const url = field(job.input, "url");
    const link = `${job.client_id}|${url}`;
    if (!brand || !url || seen.has(link)) continue;
    seen.add(link); // the same link read twice is one row, the newest
    if (now - Date.parse(job.created_at) > PRODUCT_PROGRESS_WINDOW_MS) continue;
    if (savedReads.has(job.id) || savedLinks.has(link)) continue;
    if (replaced.has(`${job.client_id}|${job.id}`) || field(job.input, "productId")) continue;

    const reading = readingOf.get(job.id);
    const stand = standOf(job, now, { live: "Reading the product's page…", failed: PAGE_FAILED })
      ?? (reading ? standOf(reading, now, { live: "Filling in the details…", failed: READ_FAILED }) : null)
      ?? { group: "needs_you" as const, label: PRODUCT_READY_LABEL, failed: false };
    if (stand.failed && (lastAdded.get(job.client_id) ?? 0) > Date.parse(job.created_at)) continue;
    rows.push({
      id: job.id, clientId: job.client_id, clientName: brand.name, clientSlug: brand.slug, title: linkTitle(url), ...stand,
      startedBy: job.created_by ? names.get(job.created_by) ?? null : null,
      href: `${templatePath(brand.slug)}?page=${job.id}${reading ? `&job=${reading.id}` : ""}`,
      createdAt: job.created_at,
    });
  }
  return rows;
}

/** When to look again: only while a product on screen is still being read. */
export function productsPollMs(rows: readonly Pick<ProductInProgress, "group">[] | undefined): number | false {
  return rows?.some((r) => r.group === "working") ? PRODUCTS_POLL_MS : false;
}
