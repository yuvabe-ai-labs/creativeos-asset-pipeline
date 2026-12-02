import { describe, it, expect } from "vitest";
import {
  creditsAddedEmail,
  creditsEndChangedEmail,
  creditsEndedNowEmail,
  creditsTakenBackEmail,
  freeCreditsEndedEmail,
  freeCreditsLowEmail,
  planStateOf,
} from "./credit-templates";
import { freeCreditsEndingEmail, lowCreditsEmail, PENDING_LINE } from "./templates";

// The owners' emails about free and added credits (D601). Dates are the last day the credits work:
// a grant ending 2026-12-03T18:30Z (4 Dec 00:00 India time) works through 3 Dec.
const to = ["o@x.com"];
const BILLING = "https://app.example/billing";
const PLANS = "https://app.example/billing/plans";
const links = { link: BILLING, plansLink: PLANS };
const NOTE = "Credits work until the end of that day, India time.";

describe("credit emails to the owners (D601)", () => {
  it("free credits running low: how much is used and left, when they end, and pick a plan", () => {
    const e = freeCreditsLowEmail({ to, agency: "Acme", usedPercent: 80, left: 100, total: 500, soonest: { left: 100, endsAt: "2026-12-03T18:30:00Z" }, plan: "none", ...links });
    expect(e.subject).toBe("You've used 80% of your free credits");
    expect(e.text).toBe([
      "Acme has used 80% of its free credits. 100 of 500 are left. They can be used until 3 Dec 2026.",
      "Pick a plan to keep making things once they run out. A plan adds new credits every month, on top of any free credits still left.",
      NOTE,
      "",
      `Pick a plan: ${PLANS}`,
    ].join("\n"));
  });

  it("free credits running low with two end dates says how many end first", () => {
    const e = freeCreditsLowEmail({ to, agency: "Acme", usedPercent: 85, left: 150, total: 1000, soonest: { left: 50, endsAt: "2026-12-03T18:30:00Z" }, plan: "none", ...links });
    expect(e.text).toContain("150 of 1,000 are left. 50 of them can be used until 3 Dec 2026.");
  });

  it("free credits ended: the last day, what went unused, and that nothing made is lost", () => {
    const e = freeCreditsEndedEmail({ to, agency: "Acme", unused: 420, endsAt: "2026-12-03T18:30:00Z", plan: "none", ...links });
    expect(e.subject).toBe("Your free credits have ended");
    expect(e.text).toContain("The free credits for Acme could be used until 3 Dec 2026. 420 of them were not used, and they can't be used any more.");
    expect(e.text).toContain("Everything you made is still in CreativeOS. Pick a plan to keep making things.");
  });

  it("credits added: free ones invite a plan without one; extra ones never do", () => {
    const free = creditsAddedEmail({ to, agency: "Acme", kind: "free", amount: 5000, endsAt: "2026-12-14T18:30:00Z", plan: "none", link: BILLING });
    expect(free.subject).toBe("5,000 free credits added for Acme");
    expect(free.text).toContain("Yuvabe added 5,000 free credits to Acme. They can be used until 14 Dec 2026.");
    expect(free.text).toContain("pick a plan");
    expect(free.text).toContain(NOTE);
    const extra = creditsAddedEmail({ to, agency: "Acme", kind: "admin", amount: 100, endsAt: "2026-12-14T18:30:00Z", plan: "none", link: BILLING });
    expect(extra.subject).toBe("100 credits added for Acme");
    expect(extra.text).not.toContain("plan");
  });

  it("end moved later: both days and what is left, no nudge", () => {
    const e = creditsEndChangedEmail({ to, agency: "Acme", kind: "free", left: 460, fromEndsAt: "2026-12-14T18:30:00Z", toEndsAt: "2026-12-19T18:30:00Z", plan: "none", ...links });
    expect(e.subject).toBe("More time to use your free credits");
    expect(e.text).toContain("The free credits for Acme can now be used until 19 Dec 2026, instead of 14 Dec 2026. 460 of them are left.");
    expect(e.text).toContain(`Open Billing: ${BILLING}`);
  });

  it("end moved sooner: both days, and free credits without a plan are asked to pick one", () => {
    const e = creditsEndChangedEmail({ to, agency: "Acme", kind: "free", left: 460, fromEndsAt: "2026-12-14T18:30:00Z", toEndsAt: "2026-12-02T18:30:00Z", plan: "none", ...links });
    expect(e.subject).toBe("Your free credits now end sooner");
    expect(e.text).toContain("can now be used until 2 Dec 2026, instead of 14 Dec 2026.");
    expect(e.text).toContain(`Pick a plan: ${PLANS}`);
    const onPlan = creditsEndChangedEmail({ to, agency: "Acme", kind: "free", left: 460, fromEndsAt: "2026-12-14T18:30:00Z", toEndsAt: "2026-12-02T18:30:00Z", plan: "paid", ...links });
    expect(onPlan.text).not.toContain("Pick a plan");
    expect(onPlan.text).not.toContain(PENDING_LINE);
  });

  it("ended now: what went unused, by kind", () => {
    const e = creditsEndedNowEmail({ to, agency: "Acme", kind: "admin", unused: 20, plan: "none", ...links });
    expect(e.subject).toBe("Your extra credits have ended");
    expect(e.text).toContain("Yuvabe ended the extra credits for Acme today. 20 credits on them were not used, and they can't be used any more.");
    expect(e.text).not.toContain("Pick a plan");
  });

  it("taken back: how many, and what is left or that none is", () => {
    const some = creditsTakenBackEmail({ to, agency: "Acme", kind: "plan", taken: 1000, left: 500, endsAt: "2026-12-14T18:30:00Z", plan: "paid", ...links });
    expect(some.text).toContain("Yuvabe removed 1,000 of the plan credits for Acme. 500 of them are left, and they can be used until 14 Dec 2026.");
    const none = creditsTakenBackEmail({ to, agency: "Acme", kind: "admin", taken: 100, left: 0, endsAt: "2026-12-14T18:30:00Z", plan: "none", ...links });
    expect(none.text).toContain("None of them are left.");
    expect(none.text).not.toContain(NOTE);
    expect(none.text).not.toContain("Pick a plan");
  });

  it("all free credits taken back, without a plan: asked to pick one", () => {
    const e = creditsTakenBackEmail({ to, agency: "Acme", kind: "free", taken: 9910, left: 0, endsAt: "2026-12-14T18:30:00Z", plan: "none", ...links });
    expect(e.text).toContain("None of them are left.\nPick a plan to keep making things.");
    expect(e.text).toContain(`Pick a plan: ${PLANS}`);
    const some = creditsTakenBackEmail({ to, agency: "Acme", kind: "free", taken: 100, left: 400, endsAt: "2026-12-14T18:30:00Z", plan: "none", ...links });
    expect(some.text).not.toContain("Pick a plan");
  });

  it("never names a vendor or uses dash phrasing", () => {
    const all = [
      freeCreditsLowEmail({ to, agency: "A", usedPercent: 80, left: 1, total: 5, soonest: null, plan: "none", ...links }),
      freeCreditsEndedEmail({ to, agency: "A", unused: 1, endsAt: "2026-12-03T18:30:00Z", plan: "pending", ...links }),
      creditsAddedEmail({ to, agency: "A", kind: "free", amount: 1, endsAt: "2026-12-03T18:30:00Z", plan: "none", link: BILLING }),
      creditsEndChangedEmail({ to, agency: "A", kind: "free", left: 1, fromEndsAt: "2026-12-03T18:30:00Z", toEndsAt: "2026-12-05T18:30:00Z", plan: "none", ...links }),
      creditsEndedNowEmail({ to, agency: "A", kind: "free", unused: 1, plan: "none", ...links }),
      creditsTakenBackEmail({ to, agency: "A", kind: "free", taken: 1, left: 0, endsAt: "2026-12-03T18:30:00Z", plan: "pending", ...links }),
    ].map((e) => e.subject + e.text).join(" ");
    expect(all).not.toMatch(/razorpay|resend|trigger|mandate|—/i);
  });
});

describe("a plan started and not paid yet is never asked to pick again (D601)", () => {
  it("reads the live subscription's status the way Billing does", () => {
    expect(planStateOf(null)).toBe("none");
    expect(planStateOf("created")).toBe("pending");
    expect(planStateOf("active")).toBe("paid");
    expect(planStateOf("cancelling")).toBe("paid");
    expect(planStateOf("payment_due")).toBe("paid");
  });

  it("every plan line says the credits come once the payment goes through, with Open Billing", () => {
    const emails = [
      freeCreditsLowEmail({ to, agency: "A", usedPercent: 80, left: 100, total: 500, soonest: null, plan: "pending", ...links }),
      freeCreditsEndedEmail({ to, agency: "A", unused: 420, endsAt: "2026-12-03T18:30:00Z", plan: "pending", ...links }),
      creditsEndChangedEmail({ to, agency: "A", kind: "free", left: 1, fromEndsAt: "2026-12-14T18:30:00Z", toEndsAt: "2026-12-02T18:30:00Z", plan: "pending", ...links }),
      creditsEndedNowEmail({ to, agency: "A", kind: "free", unused: 1, plan: "pending", ...links }),
      creditsTakenBackEmail({ to, agency: "A", kind: "free", taken: 1, left: 0, endsAt: "2026-12-03T18:30:00Z", plan: "pending", ...links }),
      freeCreditsEndingEmail({ to, agency: "A", left: 1, endsAt: "2026-12-03T18:30:00Z", pending: true, link: BILLING }),
      lowCreditsEmail({ to, agency: "A", usedPercent: 82, left: 18, total: 100, soonest: null, onPlan: false, pending: true, link: BILLING }),
    ];
    for (const e of emails) {
      expect(e.text, e.subject).toContain(PENDING_LINE);
      expect(e.text, e.subject).toContain(`Open Billing: ${BILLING}`);
      expect(e.text, e.subject).not.toMatch(/pick a plan/i);
    }
  });

  it("a gift of free credits says nothing about plans while one is being paid for", () => {
    const e = creditsAddedEmail({ to, agency: "A", kind: "free", amount: 100, endsAt: "2026-12-14T18:30:00Z", plan: "pending", link: BILLING });
    expect(e.text).not.toMatch(/plan/i);
  });
});
