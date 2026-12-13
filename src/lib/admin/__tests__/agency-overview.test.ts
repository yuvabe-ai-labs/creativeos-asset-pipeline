import { describe, it, expect } from "vitest";
import { agencyNotice, agencyStatus, recentActivity } from "../agency-overview";
import { plansStanding } from "@/lib/billing/usage-standing";

const names = {
  people: new Map([["u1", "Meera S"]]),
  clients: new Map([["c1", "Topsel Toyota"]]),
  models: new Map([["fal:seedance-2.5", "Seedance 2.5"]]),
};
const run = (over: Record<string, unknown>) => ({ id: "r1", type: "video", status: "succeeded" as const, model_used: "fal:seedance-2.5", credits_charged: 1240, user_id: "u1", client_id: "c1", created_at: "2026-11-28T10:00:00Z", ...over });

describe("agencyStatus", () => {
  it("names how the agency stands", () => {
    expect(agencyStatus("managed", null).label).toBe("Managed by Yuvabe");
    expect(agencyStatus("plans", null).label).toBe("No plan");
    expect(agencyStatus("plans", { status: "payment_due" })).toEqual({ label: "Payment due", tone: "bad" });
    expect(agencyStatus("plans", { status: "active" }).tone).toBe("ok");
  });
});

describe("recentActivity", () => {
  it("says who made what for which client, with the model and credits", () => {
    const [item] = recentActivity([run({})], [], names);
    expect(item.title).toBe("Meera S made a video for Topsel Toyota");
    expect(item.detail).toBe("Seedance 2.5 · 1,240 credits");
  });

  it("says a failed run gave its credits back, and leaves out record-only calls", () => {
    const items = recentActivity([run({ id: "a", status: "failed" }), run({ id: "b", record_only: true })], [], names);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("Meera S's video failed for Topsel Toyota");
    expect(items[0].detail).toBe("Seedance 2.5 · credits given back");
  });

  it("mixes billing changes in, newest first, up to the limit", () => {
    const log = [{ id: "l1", action: "billing_mode", before: null, after: { billing_mode: "plans" }, reason: "trial over", createdAt: "2026-11-29T00:00:00Z", actorName: "Yuvabe Operator" }];
    const items = recentActivity([run({}), run({ id: "r2", created_at: "2026-11-27T00:00:00Z" })], log, names, 2);
    expect(items.map((i) => i.id)).toEqual(["log:l1", "run:r1"]);
    expect(items[0].detail).toBe("Yuvabe Operator · trial over");
  });

  it("names someone it doesn't know plainly", () => {
    expect(recentActivity([run({ user_id: null, client_id: null, model_used: null, credits_charged: null })], [], names)[0]).toMatchObject({ title: "Someone made a video", detail: "" });
  });
});

describe("agencyNotice", () => {
  const monthEnds = "2026-11-30T18:30:00Z"; // 1 Dec, 00:00 India time
  it("is quiet while all is well", () => {
    expect(agencyNotice({ mode: "managed", limit: null }, 999_999, monthEnds)).toBeNull();
    expect(agencyNotice({ mode: "managed", limit: 50_000 }, 49_999, monthEnds)).toBeNull();
  });
  it("says a managed limit is used up and when it starts again", () => {
    expect(agencyNotice({ mode: "managed", limit: 50_000 }, 50_000, monthEnds)?.body).toContain("1 Dec 2026");
  });
  it("says a payment is due and when the plan ends", () => {
    const s = plansStanding([], { status: "payment_due", planName: "Growth", amountMinor: 999_900, paymentDueSince: "2026-11-26T06:00:00Z", currentPeriodEnd: "2026-11-27T00:00:00Z" });
    const notice = agencyNotice(s, 0, monthEnds);
    expect(notice).toMatchObject({ tone: "bad", title: "The last payment didn't go through" });
    expect(notice?.body).toContain("26 Dec 2026");
  });
  it("says a running plan's credits are used up", () => {
    const grant = { id: "g", kind: "plan" as const, credits: 80_000, used: 80_000, left: 0, endsAt: "2027-01-01T00:00:00Z" };
    const s = plansStanding([grant], { status: "active", planName: "Growth", amountMinor: 999_900, paymentDueSince: null, currentPeriodEnd: "2099-01-01T00:00:00Z" });
    expect(agencyNotice(s, 80_000, monthEnds)?.title).toBe("Credits are used up");
  });
});
