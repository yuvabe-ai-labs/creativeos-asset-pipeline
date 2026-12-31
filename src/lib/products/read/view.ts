import { JOB_LIVE_STATUSES } from "@/lib/jobs/types";
import type { StatusLine } from "@/lib/journey/thread/schema";
import { detailsFromRead, emptyDetails, mergeReading, normaliseDetails } from "../answers";
import {
  PRODUCT_PICTURES_MAX, PRODUCT_PICTURE_EXTENSIONS, PRODUCT_PICTURE_MAX_LABEL, PRODUCT_PICTURE_MAX_SIZE, PRODUCT_PICTURE_NOT_ALLOWED, READ_FAILED, readSteps,
} from "../constants";
import type { ScaffoldField } from "@/lib/templates/schema";
import type { ClientProduct, ProductForm, ProductRead } from "../schema";
import type { ReadStatus } from "./types";

// What the Add product page shows of a reading, and how a finished reading lands in its form. Pure.

/** The lines for a reading: finished steps stay, the current one moves. There is a line from the
 *  first moment ("Starting…" while the start request is in flight or the job has not answered). */
export function readingLines(status: ReadStatus | undefined, starting: boolean): StatusLine[] {
  if (starting || !status) return [{ text: "Starting…", state: "running" }];
  if (status.status === "failed") return [{ text: status.error ?? READ_FAILED, state: "failed" }];
  if (status.status === "succeeded") {
    return status.read?.supported === false ? [] : [{ text: "Details filled in. Check them.", state: "done" }];
  }
  const steps = readSteps(status.hasPage);
  const at = steps.findIndex((s) => s.now === status.phase);
  if (at < 0) return [{ text: status.phase || "Starting…", state: "running" }];
  return [
    ...steps.slice(0, at).map((s): StatusLine => ({ text: s.done, state: "done" })),
    { text: steps[at].now, state: "running" },
  ];
}

export const isReadingLive = (status: ReadStatus | undefined) => !status || JOB_LIVE_STATUSES.has(status.status);

/** Why a chosen file can't be added as a picture, or null. The sign route checks the same again. */
export function pictureProblem(file: { name: string; size: number }, have: number): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!(PRODUCT_PICTURE_EXTENSIONS as readonly string[]).includes(ext)) return PRODUCT_PICTURE_NOT_ALLOWED;
  if (file.size > PRODUCT_PICTURE_MAX_SIZE) return `Pictures can be up to ${PRODUCT_PICTURE_MAX_LABEL}.`;
  if (have >= PRODUCT_PICTURES_MAX) return `A product can have up to ${PRODUCT_PICTURES_MAX} pictures.`;
  return null;
}

export type ProductFormState = ProductForm & { categoryName: string };

export function emptyProductForm(): ProductFormState {
  return { categoryId: "", categoryName: "", name: "", productType: "", pictures: [], details: emptyDetails(), page: null };
}

/** A saved product's form. Given its category's details, its answers are converted here, once, so
 *  the page's state holds one group per detail from the start. */
export function formFromProduct(product: ClientProduct, categoryName: string, fields?: readonly ScaffoldField[]): ProductFormState {
  const { categoryId, name, productType, pictures, details, page } = product;
  return { categoryId, categoryName, name, productType, pictures, details: fields ? normaliseDetails(details, fields) : details, page };
}

/** A reading fills in what the person has not made their own and leaves the pictures alone. A
 *  product that already has a category never changes it: the form comes back as it was. */
export function applyReading(form: ProductFormState, read: Extract<ProductRead, { supported: true }>, category: { id: string; name: string; fields?: readonly ScaffoldField[] }): ProductFormState {
  if (form.categoryId && form.categoryId !== read.categoryId) return form;
  if (!form.categoryId) {
    return { ...form, categoryId: category.id, categoryName: category.name, name: read.name, productType: read.productType, details: detailsFromRead(read) };
  }
  return {
    ...form,
    name: form.details.own.name ? form.name : read.name,
    productType: form.details.own.productType ? form.productType : read.productType,
    details: mergeReading(form.details, read, category.fields),
  };
}

const sansPictures = (f: ProductFormState) => JSON.stringify({ ...f, pictures: [] });

/** Whether a finished reading goes straight into the form, or is offered first. It goes straight in
 *  only where nobody's typing is lost: this page asked for it and the form is as it was then
 *  (`startedFrom`), or a new product's page was opened again and its form is untouched. A saved
 *  product's page that did not ask (an old `?job=` address) is always asked. */
export function readingLandsAtOnce({ form, startedFrom, baseline, isNew }: {
  form: ProductFormState;
  /** The form when this page started the reading; null when it did not start it. */
  startedFrom: ProductFormState | null;
  baseline: ProductFormState;
  isNew: boolean;
}): boolean {
  if (startedFrom) return sansPictures(form) === sansPictures(startedFrom);
  return isNew && sansPictures(form) === sansPictures(baseline);
}

/** The line for a product no category fits. `kind` is what the reading took it to be; without one
 *  (an older reading, or a category since switched off) the line only names what is supported. */
export const unsupportedLine = (categories: string[], kind?: string) =>
  `${kind?.trim() ? `This looks like "${kind.trim()}", which isn't supported yet.` : "This kind of product isn't supported yet."} Right now: ${categories.join(", ")}.`;

/** Only what is stored: the form state also carries the category's name, for showing. */
export const toProductForm = ({ categoryId, name, productType, pictures, details, page }: ProductFormState): ProductForm =>
  ({ categoryId, name, productType, pictures, details, page });

/** A reading this page started whose job the address does not carry yet. `from` is the address's
 *  job when the start answered: until the address changes, it still names the old reading. */
export type PendingStart = { job: string; from: string | null };

/** The pending start, kept only while the address is as it was when the start answered. The first
 *  change of the address ends it, whatever it changes to: the new job (the page now follows it), Back,
 *  or another navigation that superseded ours. So it never outlives that one window. */
export const pendingStartFor = (pending: PendingStart | null, jobId: string | null): PendingStart | null =>
  pending && jobId === pending.from ? pending : null;

/** The Add product page's address: its reading (`?job=`) and its page read (`?page=`) side by side,
 *  each only when there is one. The one place such an address is built. */
export function addressWith(pathname: string, { job, page }: { job?: string | null; page?: string | null }): string {
  const query = new URLSearchParams();
  if (job) query.set("job", job);
  if (page) query.set("page", page);
  const text = query.toString();
  return text ? `${pathname}?${text}` : pathname;
}

/** Where a saved product's page goes once its changes are saved: its own address without `?job=` or
 *  `?page=`, so a reload does not offer the reading again (its page is saved with it now). Null
 *  when the address has neither to drop. */
export const addressAfterSave = (pathname: string, jobId: string | null, pageId: string | null = null): string | null =>
  (jobId || pageId ? pathname : null);

/** Whether this page is starting a reading: the request is in flight, or it answered and the address
 *  has not moved on yet. */
export const readingStarting = (requesting: boolean, pending: PendingStart | null) => requesting || pending !== null;

/** Fill in details (again, or Try again) may start a reading only with a picture in, every upload
 *  done, no reading starting or running (each one is paid for), and no page still being read (its
 *  words would be missed). */
export const mayStartReading = ({ starting, live, pictures, uploading, pageLive }: { starting: boolean; live: boolean; pictures: number; uploading: boolean; pageLive: boolean }) =>
  !starting && !live && pictures > 0 && !uploading && !pageLive;

/** The category a saved product's page must load besides the active ones: its own, when it has
 *  since been switched off. Null when it is among them. */
export const productCategoryToLoad = (active: ReadonlyArray<{ id: string }>, categoryId: string): string | null =>
  active.some((c) => c.id === categoryId) ? null : categoryId;
