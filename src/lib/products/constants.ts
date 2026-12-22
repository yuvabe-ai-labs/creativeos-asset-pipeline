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

/** The five steps of making a reel from a template, shown along the top (spec 2026-12-09 §3). */
export const TEMPLATE_REEL_STEPS = ["Product", "Concept and ideas", "Assets", "Rough boards", "Make it"] as const;
