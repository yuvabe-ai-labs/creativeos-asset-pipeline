import { uploadViaSignedUrl } from "@/lib/uploads/client";
import { contentTypeForExt } from "@/lib/storage/paths";
import type { ClientProduct, ProductForm, ProductSummary } from "@/lib/products/schema";
import type { ReadStatus } from "@/lib/products/read/types";
import type { PageStatus } from "@/lib/products/page/types";
import { PRODUCTS_IN_PROGRESS_FAILED, type ProductInProgress } from "@/lib/products/progress";
import { readJson } from "./read-json";

// A brand's products and the reading of their pictures (template reels, slice 2). One route per function.

const base = (clientId: string) => `/api/clients/${clientId}/products`;
const JSON_HEADERS = { "Content-Type": "application/json" };

export const productsService = {
  async list(clientId: string): Promise<{ products: ProductSummary[] }> {
    return readJson(await fetch(base(clientId)), "Could not load the products.");
  },

  /** The brand's products that are being added, for its Reels list. */
  async inProgress(clientId: string): Promise<{ products: ProductInProgress[] }> {
    return readJson(await fetch(`${base(clientId)}/in-progress`), PRODUCTS_IN_PROGRESS_FAILED);
  },

  /** The same across the brands the person is on, for the home page. */
  async allInProgress(): Promise<{ products: ProductInProgress[] }> {
    return readJson(await fetch("/api/products/in-progress"), PRODUCTS_IN_PROGRESS_FAILED);
  },

  async get(clientId: string, productId: string): Promise<{ product: ClientProduct }> {
    return readJson(await fetch(`${base(clientId)}/${productId}`), "Could not load the product.");
  },

  async add(clientId: string, form: ProductForm): Promise<{ id: string }> {
    const res = await fetch(base(clientId), { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(form) });
    return readJson(res, "Couldn't add the product. Try again.");
  },

  async save(clientId: string, productId: string, form: ProductForm): Promise<{ ok: true }> {
    const res = await fetch(`${base(clientId)}/${productId}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify(form) });
    return readJson(res, "Couldn't save the product. Try again.");
  },

  /** Sends a picture straight to storage (its bytes never pass through a route). */
  uploadPicture(clientId: string, file: File, onProgress?: (percent: number) => void): Promise<{ url: string }> {
    // The type comes from the extension, as on the server.
    const contentType = contentTypeForExt(file.name.split(".").pop() ?? "") || file.type || undefined; // the sign route signs the extension's type, and the PUT must match
    return uploadViaSignedUrl<{ url: string }>(file, {
      signEndpoint: `${base(clientId)}/pictures/sign`,
      finalizeEndpoint: `${base(clientId)}/pictures`,
      contentType,
      onProgress,
    });
  },

  async startReading(clientId: string, body: { pictures: string[]; pageJobId: string | null }): Promise<{ jobId: string }> {
    const res = await fetch(`${base(clientId)}/readings`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    return readJson(res, "Couldn't start filling in the details. Try again.");
  },

  async readingStatus(clientId: string, jobId: string): Promise<ReadStatus> {
    return readJson(await fetch(`${base(clientId)}/readings/${jobId}`), "Could not check on the reading.");
  },

  /** `replaces`: the read on the screen until now. `productId`: the saved product whose screen this is. */
  async startPage(clientId: string, body: { url: string; replaces: string | null; productId: string | null }): Promise<{ jobId: string }> {
    const res = await fetch(`${base(clientId)}/pages`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });
    return readJson(res, "Couldn't start reading the page. Try again.");
  },

  async pageStatus(clientId: string, jobId: string): Promise<PageStatus> {
    return readJson(await fetch(`${base(clientId)}/pages/${jobId}`), "Could not check on the page.");
  },
};
