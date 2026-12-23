import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { skinCategory } from "@/lib/products/__tests__/fixtures";
import { emptyProductForm, type ProductFormState } from "@/lib/products/read/view";
import type { ClientProduct } from "@/lib/products/schema";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/hooks/queries/products", () => ({ useProducts: () => ({ data: undefined, isPending: false, isError: false }) }));
vi.mock("../use-add-product-form", () => ({ useAddProductForm: vi.fn() }));

import { useAddProductForm } from "../use-add-product-form";
import { AddProduct } from "../add-product";

type Api = ReturnType<typeof useAddProductForm>;
const noop = () => {};
/** No link typed, no page read. */
const noPage: Api["page"] = { link: "", setLink: noop, problem: null, get: noop, canGet: false, lines: [], live: false, offered: [], needsGet: false };
const STORE = "https://storage.example/products";
const offered = [
  { url: `${STORE}/g1.jpg`, gallery: true }, { url: `${STORE}/g2.jpg`, gallery: true }, { url: `${STORE}/g3.jpg`, gallery: true },
  { url: `${STORE}/o1.jpg`, gallery: false }, { url: `${STORE}/o2.jpg`, gallery: false },
];
const PAGE = { url: "https://www.shop.example/p/night-cream", jobId: "7b0f7f0e-3c1a-4f7e-9d55-0c2d9a1b2c3d" };

/** What the hook hands the screen: a new product's page with nothing in it, unless told otherwise. */
function api(over: Partial<Api> = {}): Api {
  return {
    form: emptyProductForm(), category: null, uploads: [], isNew: true, changed: false, dirty: false,
    lines: [], live: false, starting: false, failed: false, unsupported: null, offered: false, saving: false,
    addFiles: noop, retryUpload: noop, dismissUpload: noop, removePicture: noop, fill: noop,
    setName: noop, setProductType: noop, setFixed: noop, addValue: noop, removeValue: noop,
    submit: noop, acceptOffer: noop, declineOffer: noop,
    page: noPage, togglePagePicture: noop, addClaim: noop, removeClaim: noop,
    ...over,
  } as Api;
}

const filled: ProductFormState = {
  categoryId: skinCategory.id, categoryName: "Skin", name: "Ceramide night cream", productType: "Night cream",
  pictures: [{ url: "https://storage.example/products/front.jpg" }],
  details: {
    fixed: {
      what_it_is: { value: "A rich night cream", source: "pictures", found: "A rich night cream" },
      key_ingredient: { value: "Ceramides", source: "brand_kb", found: "Ceramides" }, // an answer saved before D681
      where_to_buy: { value: "", source: null, found: "" },
    },
    variable: { concern: { values: [{ value: "Dry skin", source: "pictures" }], removed: [] } },
    own: { name: false, productType: false },
    maySay: { values: [], removed: [] },
  },
  page: null,
};

const one = (value: string) => ({ values: [{ value, source: "pictures" as const }], removed: [] });
/** Every detail ideas are built from has an answer. */
const ready: ProductFormState = { ...filled, details: { ...filled.details, variable: { ...filled.details.variable, moment_of_use: one("Morning"), who: one("Dry skin") } } };

const props = { clientId: "c1", clientSlug: "acme", clientName: "Acme", categories: [skinCategory], hasProducts: false, product: null as ClientProduct | null };
const render = (over: Partial<typeof props> = {}) => renderToStaticMarkup(<AddProduct {...props} {...over} />);

/** What a person reads or a screen reader says: the text, and the labels on elements. */
function visibleText(markup: string): string {
  const labels = [...markup.matchAll(/\s(?:aria-label|title|placeholder|alt)="([^"]*)"/g)].map((m) => m[1]);
  return [markup.replace(/<[^>]*>/g, " "), ...labels].join(" ");
}

/** The disabled attribute (not the `disabled:` classes every button carries). */
const DISABLED = /\sdisabled=""/;

/** The opening tag of the button whose text includes `text`. */
const buttonWith = (markup: string, text: string) => markup.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${text}`))?.[0] ?? "";

describe("AddProduct", () => {
  beforeEach(() => vi.mocked(useAddProductForm).mockReturnValue(api()));

  it("before a reading: Fill in details is disabled with no pictures, and the link waits for an address", () => {
    const html = render();
    expect(html).toContain("Add a product");
    expect(html).toContain("Paste the product&#x27;s page or upload its pictures. We fill in the details; check them and add what&#x27;s missing. Already added? Choose it instead.");
    expect(html).toContain("Not filled in yet");
    expect(buttonWith(html, "Fill in details")).toMatch(DISABLED);
    expect(html).toContain("Product page link");
    expect(html).not.toContain("Coming soon");
    expect(buttonWith(html, "Get pictures")).toMatch(DISABLED);
    expect(html).not.toContain("From the page");
    expect(html).not.toContain("Your pictures");
    expect(html).toContain("Always the client&#x27;s real product. Products are never generated.");
  });

  it("enables Fill in details once a picture is in and nothing is uploading", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: { ...emptyProductForm(), pictures: [{ url: "https://storage.example/a.jpg" }] } }));
    expect(buttonWith(render(), "Fill in details")).not.toMatch(DISABLED);
    vi.mocked(useAddProductForm).mockReturnValue(api({
      form: { ...emptyProductForm(), pictures: [{ url: "https://storage.example/a.jpg" }] },
      uploads: [{ id: "u1", preview: "blob:u1", name: "back.jpg", percent: 40, problem: null }],
    }));
    expect(buttonWith(render(), "Fill in details")).toMatch(DISABLED);
  });

  it("offers Choose an existing product only when the brand has one", () => {
    expect(render({ hasProducts: false })).not.toContain("Choose an existing product");
    expect(render({ hasProducts: true })).toContain("Choose an existing product");
  });

  it("passes the page's unsaved state to Choose an existing product, which asks only once something is picked", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({ dirty: true }));
    const html = render({ hasProducts: true });
    expect(html).toContain("Choose an existing product");
    expect(html).not.toContain("Leave without saving?");
  });

  it("during a reading: shows the lines and that the page can be left", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({ live: true, lines: [{ text: "Looking at the pictures…", state: "running" }] }));
    const html = render();
    expect(html).toContain("Looking at the pictures…");
    expect(html).toContain("You can leave this page; the details will be here when you come back.");
  });

  it("after a reading: every detail shows its source, and an empty one says Not found", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: filled, category: skinCategory }));
    const html = render();
    expect(html).toContain("Pictures");
    expect(html).toContain("Brand KB");
    expect(html).toContain("Not found");
    expect(html).toContain("Type it in");
    expect(html).toContain("For the reels · at least one of each");
    expect(html).toContain("Dry skin");
    expect(html).toContain("Add product");
    expect(html).toContain("Adds it to Acme&#x27;s products, so every reel of it can use it.");
    expect(html).toContain("Fill in details again");
  });

  it("a Skin product shows Visible on camera as one line, and three rows under For the reels", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: filled, category: skinCategory }));
    const html = render();
    const [lines, rows] = html.split("For the reels");
    expect(lines).toContain("Visible on camera");
    expect(rows).not.toContain("Visible on camera");
    for (const name of ["Concern", "Moment of use", "Who"]) expect(rows).toContain(name);
  });

  it("shows the category as text and the product type as a pick-list", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: filled, category: skinCategory }));
    const html = render();
    expect(html).toContain("Skin › Night cream");
    expect(html).toMatch(/<button[^>]*aria-label="Product type"/);
    expect(html).not.toMatch(/aria-label="Category"/);
  });

  it("never says card, scaffold, fixed or variable", () => {
    for (const state of [api(), api({ form: filled, category: skinCategory }), api({ live: true, lines: [{ text: "Starting…", state: "running" }] })]) {
      vi.mocked(useAddProductForm).mockReturnValue(state);
      expect(visibleText(render({ hasProducts: true }))).not.toMatch(/\b(card|scaffold|fixed|variable)\b/i);
    }
  });

  it("no second reading while one is starting: Fill in details again is disabled", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: filled, category: skinCategory, starting: true, live: true, lines: [{ text: "Starting…", state: "running" }] }));
    expect(buttonWith(render(), "Fill in details again")).toMatch(DISABLED);
  });

  it("a saved product says Save changes, not Add product", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: filled, category: skinCategory, isNew: false, changed: false }));
    const html = render({ product: { ...filled, id: "p1", clientId: "c1" } });
    expect(html).toContain("Save changes");
    expect(html).not.toContain("Add product");
    expect(buttonWith(html, "Save changes")).toMatch(DISABLED);
  });

  it("an unsupported product names the categories and offers no form", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({
      form: { ...emptyProductForm(), pictures: [{ url: "https://storage.example/a.jpg" }] },
      unsupported: "This kind of product isn't supported yet. Right now: Skin.",
    }));
    const html = render();
    expect(html).toContain("This kind of product isn&#x27;t supported yet. Right now: Skin.");
    expect(html).not.toContain("Try again");
    expect(html).not.toContain("Add product");
    expect(html).not.toContain("Fill in details");
    expect(html).toContain("https://storage.example/a.jpg");
  });

  it("a failed reading keeps the pictures and offers Try again", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({
      form: { ...emptyProductForm(), pictures: [{ url: "https://storage.example/a.jpg" }] },
      failed: true, lines: [{ text: "Couldn't fill in the details. Your pictures are still here. Try again.", state: "failed" }],
    }));
    const html = render();
    expect(buttonWith(html, "Try again")).not.toMatch(DISABLED);
    expect(html).toContain("https://storage.example/a.jpg");
  });

  it("a picture that failed to upload says so and can be tried again", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({ uploads: [{ id: "u1", preview: "blob:u1", name: "back.jpg", percent: 0, problem: "Upload failed" }] }));
    const html = render();
    expect(html).toContain("Upload failed");
    expect(html).toContain("Try back.jpg again");
  });

  it("Get pictures is ready once a link is typed, and a link that is not a page says so", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({ page: { ...noPage, link: "https://www.shop.example/p", canGet: true, needsGet: true } }));
    let html = render();
    expect(buttonWith(html, "Get pictures")).not.toMatch(DISABLED);
    expect(html).toContain('value="https://www.shop.example/p"');
    expect(html).toContain("Press Get pictures to use this page.");
    vi.mocked(useAddProductForm).mockReturnValue(api({ page: { ...noPage, link: "night cream", canGet: true, problem: "Paste the link to the product's page." } }));
    html = render();
    expect(html).toContain("Paste the link to the product&#x27;s page.");
  });

  it("while the page is read: its lines, that the page can be left, and Fill in details waits", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({
      form: { ...emptyProductForm(), pictures: [{ url: `${STORE}/up.jpg` }] },
      page: { ...noPage, link: PAGE.url, live: true, lines: [{ text: "Opened the page", state: "done" }, { text: "Reading the page…", state: "running" }] },
    }));
    const html = render();
    expect(html).toContain("Opened the page");
    expect(html).toContain("Reading the page…");
    expect(html).toContain("You can leave this page; the pictures will be here when you come back.");
    expect(buttonWith(html, "Get pictures")).toMatch(DISABLED);
    expect(buttonWith(html, "Fill in details")).toMatch(DISABLED);
  });

  it("shows a page's pictures with the chosen ones ticked, a count, and the rest as Your pictures", () => {
    const pictures = [...offered.slice(0, 3).map((p) => ({ url: p.url })), { url: `${STORE}/up.jpg` }];
    vi.mocked(useAddProductForm).mockReturnValue(api({
      form: { ...emptyProductForm(), pictures, page: PAGE },
      page: { ...noPage, link: PAGE.url, offered, lines: [{ text: "5 pictures from the page. Tick the ones to use.", state: "done" }] },
    }));
    const html = render();
    expect(html).toContain("From the page · 3 of 5 chosen");
    expect(html).toContain("12 at most");
    for (let n = 1; n <= 5; n++) expect(html).toContain(`aria-label="Use picture ${n}"`);
    expect(html.match(/aria-checked="true"/g)).toHaveLength(3);
    expect(html).toContain("Your pictures");
    expect(html.match(/aria-label="Remove Picture \d+"/g)).toHaveLength(1); // only the upload is under Your pictures
    expect(buttonWith(html, "Fill in details")).not.toMatch(DISABLED);
  });

  it("before a reading says what it fills in from: the page and the pictures, never the brand KB", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: { ...emptyProductForm(), pictures: [{ url: `${STORE}/g1.jpg` }], page: PAGE }, page: { ...noPage, link: PAGE.url, offered } }));
    let text = visibleText(render());
    expect(text).toMatch(/www\.shop\.example\s+Read/);
    expect(text).not.toMatch(/brand kb/i);
    vi.mocked(useAddProductForm).mockReturnValue(api());
    text = visibleText(render());
    expect(text).toMatch(/No product page\s+Not added/);
    expect(text).not.toMatch(/brand kb/i);
  });

  it("after a reading says what it was filled in from", () => {
    const clean = { ...filled, details: { ...filled.details, fixed: { what_it_is: filled.details.fixed.what_it_is } } };
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: { ...clean, page: PAGE }, category: skinCategory }));
    let html = render();
    expect(html).toContain("Filled in from the product page and 1 picture");
    expect(visibleText(html)).not.toMatch(/brand kb/i);
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: clean, category: skinCategory }));
    html = render();
    expect(html).toContain("Filled in from 1 picture<");
  });

  it("marks a suggested value, and no other", () => {
    const details = { ...filled.details, variable: { concern: { values: [{ value: "Dry skin", source: "page" as const }, { value: "Busy mornings", source: "suggested" as const }], removed: [] } } };
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: { ...filled, details }, category: skinCategory }));
    const html = render();
    expect(html.match(/>Suggested</g)).toHaveLength(1);
    expect(html).toMatch(/Busy mornings\s*<span[^>]*>Suggested</);
  });

  it("shows what a reel may say about the product, with the person's own lines marked", () => {
    const details = { ...filled.details, maySay: { values: [{ value: "Helps reduce dark spots", source: "page" as const }, { value: "Made in small batches", source: "you" as const }], removed: [] } };
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: { ...filled, details }, category: skinCategory }));
    const html = render();
    expect(html).toContain("What a reel may say about it");
    expect(html).toContain("Only what the page or the pack says. Reels claim nothing else.");
    expect(html).toContain("Helps reduce dark spots");
    expect(html).toMatch(/Made in small batches\s*<span[^>]*>You</);
    expect(html).toContain('aria-label="Add what a reel may say"');
    expect(html.match(/>You</g)).toHaveLength(1);
  });
  it("a product can't be added until every detail ideas are built from has an answer, and says which", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: filled, category: skinCategory, isNew: true }));
    const html = render();
    expect(buttonWith(html, "Add product")).toMatch(DISABLED);
    expect(visibleText(html)).toContain("Add at least one answer to Moment of use and Who.");
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: ready, category: skinCategory, isNew: true }));
    const done = render();
    expect(buttonWith(done, "Add product")).not.toMatch(DISABLED);
    expect(visibleText(done)).not.toContain("Add at least one answer");
  });
  it("a saved product still missing one does not go on to ideas", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: filled, category: skinCategory, isNew: false, nextPath: "/clients/acme/scripts/template/products/p1/ideas" }));
    const html = render();
    expect(html).not.toContain("Next: concept and ideas");
    expect(visibleText(html)).toContain("Add at least one answer to Moment of use and Who.");
  });
  it("a saved product goes on to its concept and ideas; a new one has no next step until it is added", () => {
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: ready, category: skinCategory, isNew: false, nextPath: "/clients/acme/scripts/template/products/p1/ideas" }));
    const html = render();
    expect(html).toMatch(/<a[^>]*href="\/clients\/acme\/scripts\/template\/products\/p1\/ideas"[^>]*>Next: concept and ideas</);
    vi.mocked(useAddProductForm).mockReturnValue(api({ form: filled, category: skinCategory, isNew: true, nextPath: null }));
    expect(render()).not.toContain("Next: concept and ideas");
  });
});
