import { describe, expect, it } from "vitest";
import { ApiError } from "@/services/read-json";
import type { ReadStatus } from "@/lib/products/read/types";
import { productKeys, productReadPollMs, retryProductReading } from "../products";

const running = { status: "running" } as ReadStatus;
const done = { status: "succeeded" } as ReadStatus;
const gone = new ApiError("Not found", 404);
const blip = new ApiError("Server error", 500);

describe("following a product reading", () => {
  it("keeps checking while a reading is live and stops when it ends", () => {
    expect(productReadPollMs(running, null)).toBe(1500);
    expect(productReadPollMs(done, null)).toBe(false);
  });
  it("keeps checking through a failed check, and stops when it is lost", () => {
    expect(productReadPollMs(undefined, blip)).toBe(1500);
    expect(productReadPollMs(undefined, gone)).toBe(false);
  });
  it("does not ask again for a reading that is not there", () => {
    expect(retryProductReading(0, gone)).toBe(false);
    expect(retryProductReading(0, blip)).toBe(true);
    expect(retryProductReading(1, blip)).toBe(false);
  });
});

describe("productKeys", () => {
  it("builds every key through the factory, a list and a detail under the client", () => {
    expect(productKeys.list("c1")).toEqual(["products", "c1", "list"]);
    expect(productKeys.detail("c1", "p1")).toEqual(["products", "c1", "detail", "p1"]);
    expect(productKeys.reading("c1", "j1")).toEqual(["products", "c1", "reading", "j1"]);
  });
});
