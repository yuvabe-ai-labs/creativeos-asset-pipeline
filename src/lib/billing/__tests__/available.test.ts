import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ getOrgById: vi.fn(), getOrgCreditUsage: vi.fn(), listOpenGrants: vi.fn() }));
vi.mock("@/lib/db/organizations", () => ({ getOrgById: m.getOrgById, getOrgCreditUsage: m.getOrgCreditUsage }));
vi.mock("@/lib/db/credit-grants", () => ({ listOpenGrants: m.listOpenGrants }));

import { availableCredits } from "../available";

beforeEach(() => { for (const fn of Object.values(m)) fn.mockReset(); });

describe("availableCredits", () => {
  it("adds up what is left on a paying agency's open credits", async () => {
    m.getOrgById.mockResolvedValue({ billing_mode: "plans", monthly_credit_limit: null });
    m.listOpenGrants.mockResolvedValue([{ left: 100.5 }, { left: 49.5 }]);
    expect(await availableCredits("o1")).toBe(150);
    expect(m.getOrgCreditUsage).not.toHaveBeenCalled();
  });
  it("is what is left of this month's limit for an agency Yuvabe manages, never under 0", async () => {
    m.getOrgById.mockResolvedValue({ billing_mode: "managed", monthly_credit_limit: "1000" });
    m.getOrgCreditUsage.mockResolvedValue(940);
    expect(await availableCredits("o1")).toBe(60);
    m.getOrgCreditUsage.mockResolvedValue(1200);
    expect(await availableCredits("o1")).toBe(0);
    expect(m.listOpenGrants).not.toHaveBeenCalled();
  });
  it("is null when no limit applies", async () => {
    m.getOrgById.mockResolvedValue({ billing_mode: "managed", monthly_credit_limit: null });
    expect(await availableCredits("o1")).toBeNull();
  });
  it("throws for an agency that is not there, never reads it as no limit", async () => {
    m.getOrgById.mockResolvedValue(null);
    await expect(availableCredits("o1")).rejects.toThrow();
  });
});
