import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockFrom = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: () => ({ from: mockFrom }) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/profiles", () => ({ resolveDisplayNames: vi.fn(async () => new Map([["u1", "Priya"]])) }));

import { listProductsInProgress } from "./products-progress";

type Call = [method: string, ...args: unknown[]];
function chain(result: { data?: unknown; error?: unknown }) {
  const calls: Call[] = [];
  const c: Record<string, unknown> = new Proxy({}, {
    get(_, key: string) {
      if (key === "then") return (resolve: (v: unknown) => void) => resolve({ data: null, error: null, ...result });
      return (...args: unknown[]) => { calls.push([key, ...args]); return c; };
    },
  });
  return { c, calls, arg: (method: string) => calls.find((x) => x[0] === method)?.[1] };
}
const queue = (...chains: ReturnType<typeof chain>[]) => chains.forEach((x) => mockFrom.mockReturnValueOnce(x.c));
const NOW = Date.parse("2026-12-30T12:00:00Z");
const job = (id: string, clientId: string) => ({
  id, client_id: clientId, kind: "product-page-read", status: "running", phase_message: "Reading the page…", error: null,
  input: { clientId, url: `https://shop.example.com/${id}` }, created_by: "u1", created_at: "2026-12-30T11:59:00Z", updated_at: "2026-12-30T11:59:00Z",
});

beforeEach(() => { mockFrom.mockReset(); vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => vi.useRealTimers());

describe("the products being added, from the database", () => {
  it("asks nothing for no brands", async () => {
    expect(await listProductsInProgress({ clientIds: [], orgId: "o1" })).toEqual([]);
    expect(mockFrom).not.toHaveBeenCalled();
  });
  it("asks only for the jobs when none is a page read", async () => {
    queue(chain({ data: [] }));
    expect(await listProductsInProgress({ clientIds: ["c1"], orgId: "o1" })).toEqual([]);
    expect(mockFrom).toHaveBeenCalledTimes(1);
  });
  it("reads the last day's jobs of the two kinds, without their results, in three table reads whatever their number", async () => {
    const jobs = chain({ data: [job("p1", "c1"), job("p2", "c1"), job("p3", "c2")] });
    const products = chain({ data: [{ client_id: "c1", page_url: null, page_job_id: "p2" }] });
    const brands = chain({ data: [{ id: "c1", name: "DermDoc", slug: "dermdoc" }, { id: "c2", name: "Acme", slug: "acme" }] });
    queue(jobs, products, brands);
    const rows = await listProductsInProgress({ clientIds: ["c1", "c2"], orgId: "o1" });
    expect(mockFrom).toHaveBeenCalledTimes(3);
    expect(rows.map((r) => [r.id, r.clientName, r.startedBy])).toEqual([["p1", "DermDoc", "Priya"], ["p3", "Acme", "Priya"]]);
    expect(jobs.arg("select")).not.toMatch(/result|\*/);
    expect(jobs.calls).toContainEqual(["eq", "org_id", "o1"]);
    expect(jobs.calls).toContainEqual(["in", "kind", ["product-page-read", "product-read"]]);
    expect(jobs.calls).toContainEqual(["in", "client_id", ["c1", "c2"]]);
    expect(jobs.calls).toContainEqual(["gte", "created_at", "2026-12-29T12:00:00.000Z"]);
    expect(products.calls).toContainEqual(["in", "client_id", ["c1", "c2"]]);
    // Every product of the brands, with when it was added: a failed read is dropped by that.
    expect(products.arg("select")).toBe("client_id, page_url, page_job_id, created_at");
    expect(products.calls.some((c) => c[0] === "not")).toBe(false);
  });
  it("every brand of the agency when no brands are named: its brands first, so the jobs are still found by brand", async () => {
    const all = chain({ data: [{ id: "c1" }, { id: "c2" }] });
    const jobs = chain({ data: [] });
    queue(all, jobs);
    await listProductsInProgress({ clientIds: null, orgId: "o1" });
    expect(all.calls).toContainEqual(["eq", "org_id", "o1"]);
    expect(jobs.calls).toContainEqual(["in", "client_id", ["c1", "c2"]]);
  });
  it("an agency with no brands asks for no jobs", async () => {
    queue(chain({ data: [] }));
    expect(await listProductsInProgress({ clientIds: null, orgId: "o1" })).toEqual([]);
    expect(mockFrom).toHaveBeenCalledTimes(1);
    queue(chain({ error: new Error("brands down") }));
    await expect(listProductsInProgress({ clientIds: null, orgId: "o1" })).rejects.toThrow("brands down");
  });
  it("a failed read throws: it is never 'no products being added'", async () => {
    queue(chain({ error: new Error("down") }));
    await expect(listProductsInProgress({ clientIds: ["c1"], orgId: "o1" })).rejects.toThrow("down");
    queue(chain({ data: [job("p1", "c1")] }), chain({ error: new Error("products down") }), chain({ data: [] }));
    await expect(listProductsInProgress({ clientIds: ["c1"], orgId: "o1" })).rejects.toThrow("products down");
  });
});
