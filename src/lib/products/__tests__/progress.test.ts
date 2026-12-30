import { describe, expect, it } from "vitest";
import { JOB_STOPPED_MESSAGE } from "@/lib/jobs/types";
import { PAGE_FAILED, PRODUCT_PAGE_JOB_KIND, PRODUCT_READ_JOB_KIND, READ_FAILED } from "../constants";
import { PRODUCT_READY_LABEL, linkTitle, productsInProgress, productsPollMs, type ProductJob } from "../progress";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
const LINK = "https://shop.example.com/products/night-cream?ref=1";

const page = (over: Partial<ProductJob> = {}): ProductJob => ({
  id: "p1", client_id: "c1", kind: PRODUCT_PAGE_JOB_KIND, status: "running", phase_message: "Reading the page…", error: null,
  input: { clientId: "c1", url: LINK }, created_by: "u1", created_at: ago(1), updated_at: ago(1), ...over,
});
const read = (over: Partial<ProductJob> = {}): ProductJob => ({
  id: "r1", client_id: "c1", kind: PRODUCT_READ_JOB_KIND, status: "running", phase_message: "Looking at the pictures…", error: null,
  input: { clientId: "c1", pictures: [], pageJobId: "p1" }, created_by: "u1", created_at: ago(0.5), updated_at: ago(0.5), ...over,
});
const brands = new Map([["c1", { name: "DermDoc", slug: "dermdoc" }], ["c2", { name: "Acme", slug: "acme" }]]);
const names = new Map([["u1", "Priya"]]);
const list = (jobs: ProductJob[], saved: Array<{ client_id: string; page_url: string | null; page_job_id: string | null; created_at?: string }> = []) =>
  productsInProgress({ jobs, saved: saved.map((p) => ({ created_at: ago(60 * 24 * 30), ...p })), brands, names, now: NOW });

describe("a product being added, for the Reels list", () => {
  it("names a link by its site and path, without the protocol or the query", () => {
    expect(linkTitle(LINK)).toBe("shop.example.com/products/night-cream");
    expect(linkTitle("https://www.shop.example.com/")).toBe("shop.example.com");
    expect(linkTitle("not a link")).toBe("not a link");
  });
  it("a page being read is working, with the job's own line, and opens the Add product screen at that read", () => {
    expect(list([page()])).toEqual([{
      id: "p1", clientId: "c1", clientName: "DermDoc", clientSlug: "dermdoc", title: "shop.example.com/products/night-cream",
      group: "working", label: "Reading the page…", failed: false, startedBy: "Priya",
      href: "/clients/dermdoc/scripts/template?page=p1", createdAt: ago(1),
    }]);
  });
  it("details being filled in are working too, and the address carries that reading", () => {
    const [row] = list([read(), page({ status: "succeeded" })]);
    expect(row).toMatchObject({ group: "working", label: "Looking at the pictures…", href: "/clients/dermdoc/scripts/template?page=p1&job=r1" });
  });
  it("a finished read nobody saved needs the person", () => {
    expect(list([page({ status: "succeeded" })])[0]).toMatchObject({ group: "needs_you", label: PRODUCT_READY_LABEL, failed: false });
    expect(list([read({ status: "succeeded" }), page({ status: "succeeded" })])[0]).toMatchObject({ group: "needs_you", label: PRODUCT_READY_LABEL });
  });
  it("a failed page read, or failed details, needs the person and says why", () => {
    expect(list([page({ status: "failed", error: null })])[0]).toMatchObject({ group: "needs_you", failed: true, label: PAGE_FAILED });
    expect(list([page({ status: "failed", error: "That link is not a product page." })])[0].label).toBe("That link is not a product page.");
    expect(list([read({ status: "failed", error: null }), page({ status: "succeeded" })])[0]).toMatchObject({ group: "needs_you", failed: true, label: READ_FAILED });
  });
  it("a read left running for over ten minutes has stopped", () => {
    expect(list([page({ created_at: ago(30), updated_at: ago(11) })])[0]).toMatchObject({ group: "needs_you", failed: true, label: JOB_STOPPED_MESSAGE });
  });
  it("is gone once a product of the brand has that page read, or that link", () => {
    expect(list([page({ status: "succeeded" })], [{ client_id: "c1", page_url: null, page_job_id: "p1" }])).toEqual([]);
    expect(list([page({ status: "succeeded" })], [{ client_id: "c1", page_url: LINK, page_job_id: "older" }])).toEqual([]);
    // Another brand's product with the same link hides nothing.
    expect(list([page({ status: "succeeded" })], [{ client_id: "c2", page_url: LINK, page_job_id: "x" }])).toHaveLength(1);
  });
  it("a read started from a saved product's screen is not a product being added", () => {
    expect(list([page({ input: { clientId: "c1", url: LINK, productId: "prod-1" } })])).toEqual([]);
  });
  it("a read replaced by a newer one is gone, whatever the new link", () => {
    const other = "https://shop.example.com/products/day-cream";
    const old = page({ id: "p1", status: "succeeded", created_at: ago(5) });
    expect(list([page({ id: "p2", input: { clientId: "c1", url: other, replaces: "p1" } }), old]).map((r) => r.id)).toEqual(["p2"]);
    // Replaced from a saved product's screen: the old read goes, and the new one is not listed either.
    expect(list([page({ id: "p2", input: { clientId: "c1", url: other, replaces: "p1", productId: "prod-1" } }), old])).toEqual([]);
    // Another brand's read naming it hides nothing.
    expect(list([page({ id: "p2", client_id: "c2", input: { clientId: "c2", url: other, replaces: "p1" } }), old]).map((r) => r.id)).toEqual(["p2", "p1"]);
  });
  it("a read that failed is gone once the brand has added a product after it", () => {
    const failed = page({ status: "failed", created_at: ago(20), updated_at: ago(19) });
    const product = (minutes: number, client_id = "c1") => ({ client_id, page_url: null, page_job_id: null, created_at: ago(minutes) });
    expect(list([failed], [product(5)])).toEqual([]);
    expect(list([failed], [product(40)])).toHaveLength(1); // added before the read: not this one
    expect(list([failed], [product(5, "c2")])).toHaveLength(1);
    // A read that worked is still waiting to be finished.
    expect(list([page({ status: "succeeded", created_at: ago(20) })], [product(5)])).toHaveLength(1);
  });
  it("the same link read twice is one row, the newest", () => {
    const rows = list([page({ id: "p2", created_at: ago(1) }), page({ id: "p1", status: "failed", created_at: ago(20) })]);
    expect(rows.map((r) => r.id)).toEqual(["p2"]);
  });
  it("a read older than a day, another kind of job, or a brand that is not known is left out", () => {
    expect(list([page({ created_at: ago(25 * 60), status: "succeeded" })])).toEqual([]);
    expect(list([page({ client_id: "c9" })])).toEqual([]);
    expect(list([read()])).toEqual([]); // details from pictures alone: no link to show
  });
  it("is looked at again only while one is working", () => {
    expect(productsPollMs(undefined)).toBe(false);
    expect(productsPollMs(list([page({ status: "succeeded" })]))).toBe(false);
    expect(productsPollMs(list([page()]))).toBe(4000);
  });
});
