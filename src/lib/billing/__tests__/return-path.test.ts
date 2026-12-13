import { describe, it, expect } from "vitest";
import { safeReturnPath, withReturn } from "../return-path";

describe("the way back after paying (D600)", () => {
  it("keeps a path inside the app", () => {
    expect(safeReturnPath("/clients/buta-8/canvases/reel-01?node=n1")).toBe("/clients/buta-8/canvases/reel-01?node=n1");
  });

  it("refuses other sites, billing pages and nonsense", () => {
    for (const bad of ["//evil.com", "https://evil.com", "/\\evil.com", "evil", "", null, "/billing", "/billing/plans", "/billing?x=1", "/" + "a".repeat(600)]) {
      expect(safeReturnPath(bad as string | null)).toBeNull();
    }
  });

  it("adds ?from= only when there is somewhere to come back to", () => {
    expect(withReturn("/billing/plans", "/clients/buta-8")).toBe("/billing/plans?from=%2Fclients%2Fbuta-8");
    expect(withReturn("/billing", "/")).toBe("/billing");
    expect(withReturn("/billing", "/billing/plans")).toBe("/billing");
  });
});
