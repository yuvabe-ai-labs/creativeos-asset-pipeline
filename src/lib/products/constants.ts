// Add product (spec 2026-12-17 template-reels slice 2). Canonical limits, labels and paths.

export const PRODUCT_PICTURE_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "avif"] as const;
/** What a person is told when a file is not one of those. */
export const PRODUCT_PICTURE_NOT_ALLOWED = "Use a jpg, png, webp or avif picture.";
export const PRODUCT_PICTURE_MAX_SIZE = 10 * 1024 * 1024;
export const PRODUCT_PICTURE_MAX_LABEL = "10 MB";
export const PRODUCT_PICTURES_MAX = 12;
export const PRODUCT_READ_MODEL = "gemini-3.8-flash";
export const PRODUCT_READ_JOB_KIND = "product-read";
/** The one field shown as a pick-list bound to the product's own product type, never asked of the model. */
export const PRODUCT_TYPE_FIELD_KEY = "product_type";

/** A reading started with a page whose read can't be found any more (or is another client's). */
export const PAGE_AGAIN = "Press Get pictures again.";
/** Reading a product's page (D685): its own kind of background job. */
export const PRODUCT_PAGE_JOB_KIND = "product-page-read";
/** How much of a page's words the reading is sent. */
export const PAGE_TEXT_MAX = 40_000;
/** The crawler that opens the page in a browser and returns its words and its html. */
export const PRODUCT_PAGE_ACTOR = "apify~website-content-crawler";
/** How long the crawler is waited on before its run is stopped. */
export const PAGE_READ_BUDGET_MS = 120_000;
/** How many of a page's pictures are offered, gallery first (D682). */
export const PAGE_PICTURES_MAX = 20;
/** A picture with a side shorter than this is an icon or a thumbnail, never offered. */
export const PAGE_PICTURE_MIN_SIDE = 200;
/** The most that is read of the page's own html, asked for plainly beside the crawler. */
export const PAGE_PLAIN_MAX_BYTES = 3 * 1024 * 1024;
/** How long bringing the pictures in may take in all; then the read ends with the ones it has. */
export const PAGE_PICTURES_BUDGET_MS = 90_000;
/** How long one picture is waited for. */
export const PAGE_PICTURE_TIMEOUT_MS = 8_000;
/** The lines of a page read, in order. */
export const PAGE_STEPS = [
  { now: "Opening the page…", done: "Opened the page" },
  { now: "Reading the page…", done: "Read the page" },
  { now: "Bringing in the pictures…", done: "Brought in the pictures" },
] as const;
export const PAGE_FAILED = "Couldn't read that page. Add pictures instead.";
export const PAGE_NO_PICTURES = "No pictures found on that page. Its words will still be used.";

const LOOK = { now: "Looking at the pictures…", done: "Looked at the pictures" };
const PAGE = { now: "Reading the product page…", done: "Read the product page" };
const CATEGORY = { now: "Working out the category…", done: "Worked out the category" };
const DETAILS = { now: "Filling in the details…", done: "Filled in the details" };
/** The lines of a reading, in order. The page's line is there only when a page is read (D681). */
export function readSteps(hasPage: boolean): ReadonlyArray<{ now: string; done: string }> {
  return hasPage ? [LOOK, PAGE, CATEGORY, DETAILS] : [LOOK, CATEGORY, DETAILS];
}
export const READ_FAILED = "Couldn't fill in the details. Your pictures are still here. Try again.";

export function templatePath(slug: string, productId?: string): string {
  const base = `/clients/${slug}/scripts/template`;
  return productId ? `${base}/products/${productId}` : base;
}

/** The four steps of making a reel from a template, shown along the top (spec 2026-12-09 §3; no assets step, D687). */
export const TEMPLATE_REEL_STEPS = ["Product", "Concept and ideas", "Rough boards", "Make it"] as const;

/** Said for a detail ideas are built from that has no answer (the screen and both write routes). */
export const needsAnswer = (name: string) => `Add at least one answer to ${name}.`;
