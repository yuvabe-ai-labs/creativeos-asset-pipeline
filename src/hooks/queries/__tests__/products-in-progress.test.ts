import { beforeEach, describe, expect, it, vi } from "vitest";

// The mutations that change what is "being added" refresh both Reels lists. The hooks are called
// with React Query stood in for, so what each one does on success can be run here.
const m = vi.hoisted(() => ({ invalidateQueries: vi.fn(), setQueryData: vi.fn(), startPage: vi.fn(), startReading: vi.fn(), save: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: m.invalidateQueries, setQueryData: m.setQueryData }),
  useMutation: (options: unknown) => options,
  useQuery: (options: unknown) => options,
}));
vi.mock("@/services/products.service", () => ({ productsService: { startPage: m.startPage, startReading: m.startReading, save: m.save } }));

import { productKeys, useSaveProduct, useStartProductPage, useStartProductReading } from "../products";

type Options = { mutationFn: (arg: unknown) => unknown; onSuccess: (data: unknown, arg: unknown) => unknown };
const options = (hook: unknown) => hook as Options;
const refreshed = () => m.invalidateQueries.mock.calls.map(([arg]) => (arg as { queryKey: readonly unknown[] }).queryKey);

beforeEach(() => { for (const fn of Object.values(m)) fn.mockReset(); });

describe("the Reels lists follow a product being added", () => {
  it("Get pictures sends the read it replaces and the saved product, and refreshes both lists", () => {
    const start = options(useStartProductPage("c1"));
    void start.mutationFn({ url: "https://shop.example/p", replaces: "j0", productId: "prod-1" });
    expect(m.startPage).toHaveBeenCalledWith("c1", { url: "https://shop.example/p", replaces: "j0", productId: "prod-1" });
    start.onSuccess({ jobId: "j1" }, {});
    expect(refreshed()).toEqual(expect.arrayContaining([productKeys.inProgress("c1"), productKeys.allInProgress()]));
  });
  it("Fill in details refreshes both lists", () => {
    options(useStartProductReading("c1")).onSuccess({ jobId: "r1" }, {});
    expect(refreshed()).toEqual(expect.arrayContaining([productKeys.inProgress("c1"), productKeys.allInProgress()]));
  });
  it("saving a product refreshes both lists", () => {
    options(useSaveProduct("c1", "prod-1")).onSuccess({}, { name: "Night cream" });
    expect(refreshed()).toEqual(expect.arrayContaining([productKeys.inProgress("c1"), productKeys.allInProgress()]));
  });
});
