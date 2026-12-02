import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/actions/billing-admin", () => ({
  setBillingModeAction: vi.fn(), grantCreditsAction: vi.fn(), takeBackCreditsAction: vi.fn(), setGrantEndAction: vi.fn(),
}));
vi.mock("@/lib/actions/admin", () => ({ updateOrgCreditLimitAction: vi.fn() }));
vi.mock("@/hooks/queries/billing-history", () => ({
  useBillingLogPage: () => ({ data: undefined, isFetching: false, isError: false }),
  useOwnerPaymentsPage: () => ({ data: undefined, isFetching: false, isError: false }),
}));

import { BillingTab } from "../billing-tab";
import type { OpenGrant } from "@/lib/billing/grants";

const free: OpenGrant = { id: "g1", kind: "free", credits: 50000, used: 1200, left: 48800, endsAt: "2026-12-03T18:30:00.000Z" };
const plan: OpenGrant = { id: "g2", kind: "plan", credits: 100000, used: 0, left: 100000, endsAt: "2026-12-24T18:30:00.000Z" };
const base = { orgId: "org", planType: "standard", monthlyLimit: 500, log: { entries: [], total: 0 }, payments: { payments: [], total: 0 } };
const entry = (i: number) => ({ id: `l${i}`, action: "mode", before: { billing_mode: "managed" }, after: { billing_mode: "plans" }, reason: `r${i}`, createdAt: "2026-11-23T05:00:00Z", actorName: "Yuvabe Operator" });

describe("Billing tab", () => {
  it("shows a managed agency's limit and no credits", () => {
    const html = renderToStaticMarkup(<BillingTab {...base} mode="managed" grants={[]} />);
    expect(html).toContain("Managed by Yuvabe");
    expect(html).toContain("Monthly credit limit");
    expect(html).not.toContain("Add credits");
    expect(html).toContain("Yuvabe pays. The agency is never charged.");
    expect(html).not.toContain("Custom plan");
  });

  it("marks a custom plan", () => {
    expect(renderToStaticMarkup(<BillingTab {...base} planType="custom" mode="plans" grants={[]} />)).toContain("Custom plan");
  });

  it("lists a paying agency's credits, first-ending first, with what is left", () => {
    const html = renderToStaticMarkup(<BillingTab {...base} mode="plans" grants={[free, plan]} />);
    expect(html).toContain("Pays for a plan");
    expect(html).not.toContain("Monthly credit limit");
    expect(html).toContain("1,48,800 left");
    expect(html).toContain("48,800 of 50,000 left");
    expect(html).toContain("until 3 Dec 2026");
    expect(html.indexOf("Free credits")).toBeLessThan(html.indexOf("1,00,000 of 1,00,000"));
    expect(html).toContain("Add credits");
    expect(html).not.toContain("Give free credits");
  });

  it("shows the log ten at a time, with how many changes and a pager once it runs past a page", () => {
    const short = renderToStaticMarkup(<BillingTab {...base} mode="managed" grants={[]} log={{ entries: [entry(1)], total: 1 }} />);
    expect(short).toContain("r1");
    expect(short).not.toContain("Page 1 of");
    const long = renderToStaticMarkup(<BillingTab {...base} mode="managed" grants={[]} log={{ entries: Array.from({ length: 10 }, (_, i) => entry(i)), total: 37 }} />);
    expect(long).toContain("37 changes");
    expect(long).toContain("Page 1 of 4");
    expect(long).toContain("Older");
  });

  it("says runs are stopped when a paying agency has no credits", () => {
    const html = renderToStaticMarkup(<BillingTab {...base} mode="plans" grants={[]} />);
    expect(html).toContain("No credits. AI runs are stopped until credits are added or a plan is bought.");
  });

  it("writes the log in plain words with who and why", () => {
    const log = [{ id: "l1", action: "grant", before: null, after: { kind: "free", credits: 50000, ends_at: "2026-12-03T18:30:00Z" }, reason: "Trial", createdAt: new Date().toISOString(), actorName: "Yuva" }];
    const html = renderToStaticMarkup(<BillingTab {...base} mode="plans" grants={[]} log={{ entries: log, total: 1 }} />);
    expect(html).toContain("Gave 50,000 free credits until 3 Dec 2026");
    expect(html).toContain("Yuva · Trial");
  });

  const sub = { id: "s", status: "active" as const, priceId: "p", nextPriceId: null, planName: "Studio", amountMinor: 1_200_000, credits: 100_000, currentPeriodEnd: "2026-12-21T00:00:00Z", razorpaySubscriptionId: "sub_1", paymentDueSince: null, next: null, approval: null };

  it("says where a new price waiting for approval stands, and a plan that ended without it (D595)", () => {
    const asked = { state: "asked" as const, priceId: "p2", planName: "Studio", amountMinor: 1_400_000, credits: 100_000, endsAt: "2026-12-21T00:00:00Z" };
    const html = renderToStaticMarkup(<BillingTab {...base} mode="plans" grants={[]} subscription={{ ...sub, status: "cancelling", approval: asked }} />);
    expect(html).toContain("Waiting for approval");
    expect(html).toContain("Waiting for the owner to approve ₹14,000 a month until 21 Dec 2026. The plan ends then if they don&#x27;t.");
    const log = [{ id: "l1", action: "price_not_approved", before: null, after: { amount_minor: 1_400_000, ends_at: "2026-12-21T00:00:00Z" }, reason: null, createdAt: "2026-12-21T00:00:00Z", actorName: null }];
    const ended = renderToStaticMarkup(<BillingTab {...base} mode="plans" grants={[]} log={{ entries: log, total: 1 }} />);
    expect(ended).toContain("Ended 21 Dec 2026: the owner didn&#x27;t approve the new price.");
  });

  it("shows a paying agency's plan, its price and when it renews", () => {
    const html = renderToStaticMarkup(<BillingTab {...base} mode="plans" grants={[]} subscription={sub} />);
    expect(html).toContain("Studio");
    expect(html).toContain("₹12,000 a month + GST");
    expect(html).toContain("Active");
    expect(html).toContain("Renews 21 Dec 2026");
  });

  it("says what happens to the price at renewal, as far as the move got (D593)", () => {
    const next = (state: "scheduled" | "waiting" | "refused") => ({
      ...sub,
      nextPriceId: "p2",
      next: { priceId: "p2", planName: "Studio", amountMinor: 1_400_000, credits: 100_000, state, refused: state === "refused" ? ("emandate" as const) : null },
    });
    expect(renderToStaticMarkup(<BillingTab {...base} mode="plans" grants={[]} subscription={next("scheduled")} />)).toContain("Renews 21 Dec 2026 · moves to ₹14,000 a month then");
    expect(renderToStaticMarkup(<BillingTab {...base} mode="plans" grants={[]} subscription={next("waiting")} />)).toContain("move to ₹14,000 a month not set up yet");
    expect(renderToStaticMarkup(<BillingTab {...base} mode="plans" grants={[]} subscription={next("refused")} />)).toContain("stays on this price: pays by bank mandate, so it can&#x27;t move to ₹14,000 a month");
  });

  it("warns when a payment is due, and says when a cancelled plan ends", () => {
    expect(renderToStaticMarkup(<BillingTab {...base} mode="plans" grants={[]} subscription={{ ...sub, status: "payment_due" }} />))
      .toContain("AI runs are stopped until the payment goes through");
    expect(renderToStaticMarkup(<BillingTab {...base} mode="plans" grants={[]} subscription={{ ...sub, status: "cancelling" }} />))
      .toContain("Works until 21 Dec 2026");
  });

  it("says when a paying agency has no plan yet", () => {
    expect(renderToStaticMarkup(<BillingTab {...base} mode="plans" grants={[]} />)).toContain("No plan yet.");
  });
});
