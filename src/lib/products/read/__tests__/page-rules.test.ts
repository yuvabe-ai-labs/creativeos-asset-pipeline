import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { skinCategory } from "../../__tests__/fixtures";
import { emptyDetails } from "../../answers";
import { addressAfterSave, addressWith, mayStartReading, pendingStartFor, productCategoryToLoad, readingStarting, toProductForm, type PendingStart, type ProductFormState } from "../view";

const state: ProductFormState = {
  categoryId: "skin", categoryName: "Skin", name: "Glow Serum", productType: "Serum",
  pictures: [{ url: "https://storage.example/a.jpg" }], details: emptyDetails(), page: null,
};

describe("toProductForm", () => {
  it("sends only what is stored: never the category's name", () => {
    const body = toProductForm(state);
    expect(body).not.toHaveProperty("categoryName");
    expect(Object.keys(body).sort()).toEqual(["categoryId", "details", "name", "page", "pictures", "productType"]);
    expect(body.name).toBe("Glow Serum");
  });
});

describe("readingStarting", () => {
  const answered: PendingStart = { job: "job-2", from: "job-1" }; // the start answered while the address named job-1
  /** The pending start through a run of addresses, as the page re-checks it on every render. */
  const through = (addresses: Array<string | null>) =>
    addresses.reduce<{ pending: PendingStart | null; seen: boolean[] }>((acc, jobId) => {
      const pending = pendingStartFor(acc.pending, jobId);
      return { pending, seen: [...acc.seen, readingStarting(false, pending)] };
    }, { pending: answered, seen: [] }).seen;

  it("is starting while the start request is in flight", () => {
    expect(readingStarting(true, null)).toBe(true);
  });
  it("is still starting once it answered, while the address still names the old reading", () => {
    expect(through(["job-1", "job-1"])).toEqual([true, true]);
    expect(pendingStartFor({ job: "job-2", from: null }, null)).not.toBeNull(); // a new product's page, no job yet
  });
  it("matched, then Back: forgotten once the address carried it, so Back does not stick", () => {
    expect(through(["job-1", "job-2", "job-1"])).toEqual([true, false, false]);
    expect(through(["job-2", null])).toEqual([false, false]);
  });
  it("never matched, then the address changed: not starting for good", () => {
    expect(through(["job-1", "job-3"])).toEqual([true, false]);
    expect(through(["job-1", null, "job-1"])).toEqual([true, false, false]);
  });
  it("is not starting when nothing was started", () => {
    expect(readingStarting(false, null)).toBe(false);
    expect(pendingStartFor(null, "job-1")).toBeNull();
  });
});

describe("mayStartReading", () => {
  const ok = { starting: false, live: false, pictures: 1, uploading: false, pageLive: false };
  it("allows a reading with a picture in and nothing else going on", () => {
    expect(mayStartReading(ok)).toBe(true);
  });
  it("never starts a second reading while one is starting or live", () => {
    expect(mayStartReading({ ...ok, starting: true })).toBe(false);
    expect(mayStartReading({ ...ok, live: true })).toBe(false);
  });
  it("waits for a picture, and for every upload to finish", () => {
    expect(mayStartReading({ ...ok, pictures: 0 })).toBe(false);
    expect(mayStartReading({ ...ok, uploading: true })).toBe(false);
    expect(mayStartReading({ ...ok, pageLive: true })).toBe(false); // the page is still being read: its words are not ready
  });
});

describe("productCategoryToLoad", () => {
  it("loads nothing when the product's category is switched on", () => {
    expect(productCategoryToLoad([skinCategory], skinCategory.id)).toBeNull();
  });
  it("loads the product's own category when it has since been switched off", () => {
    expect(productCategoryToLoad([], skinCategory.id)).toBe(skinCategory.id);
    expect(productCategoryToLoad([{ ...skinCategory, id: "other" }], skinCategory.id)).toBe(skinCategory.id);
  });
});

describe("addressAfterSave", () => {
  it("drops the reading from a saved product's address, and leaves an address without one alone", () => {
    expect(addressAfterSave("/clients/acme/scripts/template/products/p1", "job-1")).toBe("/clients/acme/scripts/template/products/p1");
    expect(addressAfterSave("/clients/acme/scripts/template/products/p1", null)).toBeNull();
  });
  it("ends no start in progress wrongly: the address going to none ends a pending start, as any move does", () => {
    expect(pendingStartFor({ job: "job-2", from: "job-1" }, null)).toBeNull();
  });
});

describe("addressWith", () => {
  it("keeps the reading and the page read side by side, and drops what is not there", () => {
    expect(addressWith("/p", { job: "J", page: "P" })).toBe("/p?job=J&page=P");
    expect(addressWith("/p", { job: null, page: "P" })).toBe("/p?page=P");
    expect(addressWith("/p", { job: "J" })).toBe("/p?job=J");
    expect(addressWith("/p", {})).toBe("/p");
  });
  it("after a save drops both, and is null when there is neither", () => {
    expect(addressAfterSave("/p", null, "P")).toBe("/p");
    expect(addressAfterSave("/p", "J", "P")).toBe("/p");
    expect(addressAfterSave("/p", null, null)).toBeNull();
  });
});

// D681: From a template is its own way in, with no brand KB and no market research behind it, for now.
describe("the pages that open without a brand KB", () => {
  const source = (path: string) => readFileSync(join(process.cwd(), "src/app/clients/[id]", path), "utf8");
  const OPEN = ["scripts/(library)/page.tsx", "scripts/template/page.tsx", "scripts/template/products/[productId]/page.tsx"];
  const CHECKED = ["scripts/[scriptId]/page.tsx", "avatars/(library)/page.tsx", "avatars/new/page.tsx", "avatars/[avatarId]/page.tsx", "(canvases)/page.tsx"];

  it("the Scripts page and both Add product pages never send anyone to the brand KB", () => {
    for (const path of OPEN) expect(source(path), path).not.toContain("redirectUnlessKbReady");
  });
  it("the Add product pages do not wait for market research either", () => {
    for (const path of OPEN.slice(1)) expect(source(path), path).not.toContain("scriptsLocked");
  });
  it("a script's own page, the avatars and the canvases still need the brand KB", () => {
    for (const path of CHECKED) expect(source(path), path).toContain("redirectUnlessKbReady(client");
  });
  it("writing a new script still needs the brand KB", () => {
    expect(readFileSync(join(process.cwd(), "src/app/api/clients/[id]/scripts/route.ts"), "utf8")).toContain("if (!isKbReady(client)) return apiError(KB_NOT_READY_MESSAGE, 409)");
  });
});
