import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ owners: vi.fn(), live: vi.fn(), send: vi.fn(), log: vi.fn(), told: vi.fn() }));
vi.mock("../owners", () => ({ ownersOf: m.owners }));
vi.mock("@/lib/db/billing-subscriptions", () => ({ getLiveSubscription: m.live }));
vi.mock("@/lib/email/send", () => ({ sendEmail: m.send }));
vi.mock("@/lib/db/owner-credit-emails", () => ({ logOwnerEmails: m.log }));
vi.mock("@/lib/db/billing-admin", () => ({ setGrantTold: m.told }));

import { tellCreditsAdded, tellEndChanged, tellTakenBack } from "../admin-credit-emails";

// 1 Dec 2026, noon India time.
const NOW = Date.parse("2026-12-01T06:30:00Z");
const NOW_ISO = new Date(NOW).toISOString();
const grant = (over: Record<string, unknown> = {}) => ({
  id: "g1", orgId: "org_1", kind: "free" as const, credits: 500, used: 40, endsAt: "2026-12-14T18:30:00.000Z", ...over,
});

beforeEach(() => {
  for (const fn of Object.values(m)) fn.mockReset();
  process.env.APP_URL = "https://app.example";
  m.owners.mockResolvedValue({ agency: "Acme", to: ["o@acme.test"], billingMode: "plans" });
  m.live.mockResolvedValue(null);
  m.send.mockResolvedValue({ sent: true });
  m.log.mockResolvedValue(undefined);
  m.told.mockResolvedValue(undefined);
});

describe("emails about Yuvabe's credit changes (D601)", () => {
  it("credits added: the owners are told and it is logged", async () => {
    await tellCreditsAdded("org_1", "free", 100, "2026-12-20");
    expect(m.send.mock.calls[0][0].subject).toBe("100 free credits added for Acme");
    expect(m.log).toHaveBeenCalledWith([{ orgId: "org_1", after: { email: "credits_added", kind: "free", credits: 100, ends_at: "2026-12-20T18:30:00.000Z" } }]);
  });

  it("a later end: emailed, and the 3-day reminder comes again before the new day", async () => {
    await tellEndChanged(grant(), "2026-12-20", NOW);
    expect(m.send.mock.calls[0][0].subject).toBe("More time to use your free credits");
    expect(m.told).toHaveBeenCalledWith("g1", { endingWarnedAt: null, endedToldAt: null });
  });

  it("an end within 3 days: this email is the reminder", async () => {
    await tellEndChanged(grant(), "2026-12-03", NOW);
    expect(m.send.mock.calls[0][0].subject).toBe("Your free credits now end sooner");
    expect(m.told).toHaveBeenCalledWith("g1", { endingWarnedAt: NOW_ISO, endedToldAt: null });
  });

  it("an end within 3 days whose email failed leaves the reminder to the hourly check", async () => {
    m.send.mockResolvedValue({ sent: false, reason: "failed" });
    await tellEndChanged(grant(), "2026-12-03", NOW);
    expect(m.told).toHaveBeenCalledWith("g1", { endingWarnedAt: null, endedToldAt: null });
    expect(m.log).not.toHaveBeenCalled();
  });

  it("End now: emailed with what went unused, and marked told so the hourly check doesn't repeat it", async () => {
    await tellEndChanged(grant(), null, NOW);
    expect(m.send.mock.calls[0][0].text).toContain("460 credits on them were not used");
    expect(m.told).toHaveBeenCalledWith("g1", { endedToldAt: NOW_ISO });
  });

  it("the same last day saved again sends nothing and changes no reminder", async () => {
    await tellEndChanged(grant(), "2026-12-14", NOW);
    expect(m.send).not.toHaveBeenCalled();
    expect(m.told).not.toHaveBeenCalled();
  });

  it("End now on a used-up grant, or one with only a fraction left, sends nothing", async () => {
    await tellEndChanged(grant({ used: 499.6 }), null, NOW);
    await tellEndChanged(grant({ used: 500 }), null, NOW);
    expect(m.send).not.toHaveBeenCalled();
    expect(m.told).not.toHaveBeenCalled();
  });

  it("a plan's credits never touch the free-credit reminders", async () => {
    m.live.mockResolvedValue({ status: "active" });
    await tellEndChanged(grant({ kind: "plan" }), "2026-12-20", NOW);
    expect(m.send).toHaveBeenCalled();
    expect(m.told).not.toHaveBeenCalled();
  });

  it("taken back: how many and what is left", async () => {
    await tellTakenBack(grant(), 400);
    expect(m.send.mock.calls[0][0].text).toContain("Yuvabe removed 400 of the free credits for Acme. 60 of them are left");
  });

  it("a managed agency is never emailed about credits it doesn't use", async () => {
    m.owners.mockResolvedValue({ agency: "Acme", to: ["o@acme.test"], billingMode: "managed" });
    await tellCreditsAdded("org_1", "free", 100, "2026-12-20");
    await tellTakenBack(grant(), 1);
    expect(m.send).not.toHaveBeenCalled();
  });

  it("all free credits taken back without a plan: asked to pick one; with a plan being paid: told it's on its way", async () => {
    await tellTakenBack(grant(), 460);
    expect(m.send.mock.calls[0][0].text).toContain("Pick a plan to keep making things.");
    m.live.mockResolvedValue({ status: "created" });
    await tellTakenBack(grant(), 460);
    expect(m.send.mock.calls[1][0].text).toContain("its credits are added as soon as the payment goes through");
  });

  it("taken back leaving only a fraction: reads as none left, and free credits get the plan line", async () => {
    await tellTakenBack(grant({ used: 40.6 }), 459);
    const text = m.send.mock.calls[0][0].text;
    expect(text).toContain("None of them are left.");
    expect(text).toContain("Pick a plan to keep making things.");
  });

  it("no owner to tell, or a failure, never throws", async () => {
    m.owners.mockResolvedValue(null);
    await expect(tellTakenBack(grant(), 1)).resolves.toBeUndefined();
    m.owners.mockRejectedValue(new Error("down"));
    await expect(tellCreditsAdded("org_1", "admin", 1, "2026-12-20")).resolves.toBeUndefined();
    expect(m.send).not.toHaveBeenCalled();
  });
});
