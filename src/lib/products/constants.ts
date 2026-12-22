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

export const READ_STEPS = [
  { now: "Looking at the pictures…", done: "Looked at the pictures" },
  { now: "Reading the brand KB…", done: "Read the brand KB" },
  { now: "Working out the category…", done: "Worked out the category" },
  { now: "Filling in the details…", done: "Filled in the details" },
] as const;
export const READ_FAILED = "Couldn't fill in the details. Your pictures are still here. Try again.";

export function templatePath(slug: string, productId?: string): string {
  const base = `/clients/${slug}/scripts/template`;
  return productId ? `${base}/products/${productId}` : base;
}

/** The five steps of making a reel from a template, shown along the top (spec 2026-12-09 §3). */
export const TEMPLATE_REEL_STEPS = ["Product", "Concept and ideas", "Assets", "Rough boards", "Make it"] as const;
