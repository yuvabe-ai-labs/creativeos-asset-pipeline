import { describe, it, expect } from "vitest";
import { doneCopy, donePhase, type DonePaid } from "@/lib/billing/checkout-done";
import { billingKey, type OwnerBillingSummary } from "@/lib/billing/summary";

const before: OwnerBillingSummary = { mode: "plans", state: "free", left: 5_000, total: 5_000, freeLeft: 5_000, freeEndsAt: null, planEndsAt: null };
const after: OwnerBillingSummary = { ...before, state: "ok", left: 85_000, total: 85_000, planEndsAt: "2026-12-30T18:30:00Z" };
const paid = (over: Partial<DonePaid> = {}): DonePaid => ({ kind: "plan", label: "Growth", credits: null, before: billingKey(before), settled: false, ...over });

describe("after paying (D600)", () => {
  it("is confirming while the agency's billing hasn't changed, and done once it has", () => {
    expect(donePhase(paid(), before, false)).toBe("confirming");
    expect(donePhase(paid(), after, false)).toBe("done");
  });

  it("stops waiting on screen after the minute, and never claims done before it is", () => {
    expect(donePhase(paid(), before, true)).toBe("slow");
    expect(doneCopy(paid(), before, "slow").title).toBe("Your payment went through");
  });

  it("with nothing to compare against, trusts only the server's own record", () => {
    expect(donePhase(paid({ before: null }), after, false)).toBe("confirming");
    expect(donePhase(paid({ before: null, settled: true }), after, false)).toBe("done");
  });

  it("says what there is to use: the plan, or a top-up's credits", () => {
    expect(doneCopy(paid(), after, "done")).toEqual({ title: "Growth is active", body: "You have 85,000 credits to use." });
    expect(doneCopy(paid({ kind: "topup", label: "Small top-up", credits: 10_000 }), after, "done").title).toBe("10,000 credits added");
  });
});
