import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PlanSummary } from "../owner/plan-summary";
import { PlanLine } from "@/components/admin/billing/plan-line";
import { CreditGrantList } from "../credit-grant-list";
import { plansStanding, usageNotice, usageTiles } from "@/lib/billing/usage-standing";
import type { UsageOverview } from "@/lib/billing/usage-overview";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => "/billing", useSearchParams: () => new URLSearchParams() }));

// One cancelled plan, one end day on every screen (D601): its period ends 30 Dec 00:00 India time,
// so it works through 29 Dec, and no view may say 30 Dec.
const END = "2026-12-29T18:30:00.000Z";
const NOW = new Date("2026-12-02T06:00:00Z");
const sub = {
  id: "s", status: "cancelling" as const, priceId: "p1", nextPriceId: null, planName: "Starter", amountMinor: 299_900, credits: 25_000,
  currentPeriodEnd: END, razorpaySubscriptionId: "sub_1", paymentDueSince: null, next: null, approval: null,
};
const month: UsageOverview = {
  period: "this_month", from: "2026-11-30T18:30:00.000Z", to: "2026-12-31T18:30:00.000Z", total: 0, runs: 0, previousTotal: 95,
  last7: 95, prev7: 0, days: [], groups: { kind: [], model: [], member: [], client: [], canvas: [] },
};
const html = (el: ReactElement) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>);
const standing = (left: number) =>
  plansStanding([{ id: "g", kind: "plan", credits: 25_000, used: 25_000 - left, left, endsAt: END }], { ...sub, currentPeriodEnd: END }, NOW);

describe("a cancelled plan names the same last day everywhere", () => {
  it("Usage tiles, the plan card, the credits list and Admin all say 29 Dec, never 30 Dec", () => {
    const views = [
      usageTiles(standing(25_000), month, month, NOW).map((t) => `${t.value} ${t.sub}`).join(" "),
      html(<PlanSummary subscription={sub} />),
      html(<CreditGrantList grants={[{ id: "g", kind: "plan", credits: 25_000, used: 0, left: 25_000, endsAt: END }]} empty="none" />),
      html(<PlanLine subscription={sub} />),
    ];
    for (const v of views) {
      expect(v).toMatch(/29 Dec/);
      expect(v).not.toMatch(/30 Dec/);
    }
  });

  it("used up on a cancelled plan: the banner says it ends on that day, not that it renews", () => {
    const notice = usageNotice(standing(0), month, NOW);
    expect(notice?.body).toBe("AI runs are paused. Top up to keep going until your plan ends on 29 Dec 2026.");
  });
});
