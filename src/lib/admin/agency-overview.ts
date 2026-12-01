// Admin's agency page, Overview tab: the header's status, and recent activity as one list.
// Pure and client-safe: built from what the page already loads (the first page of generations and
// of the billing log), so the tab makes no request of its own.
import { describeBillingChange } from "@/lib/billing/log-text";
import { runTypeLabel } from "@/lib/billing/usage-kinds";
import type { BillingMode } from "@/lib/billing/grants";
import type { BillingLogEntry } from "@/lib/db/billing-admin";
import { PAYMENT_DUE_END_DAYS } from "@/lib/billing/constants";
import { formatDay, todayIst } from "@/lib/billing/dates";
import type { UsageStanding } from "@/lib/billing/usage-standing";

export type AgencyStatus = { label: string; tone: "ok" | "bad" | "brand" | "muted" };

type Sub = { status: "created" | "active" | "payment_due" | "cancelling" } | null;

/** The one tag beside the agency's name. */
export function agencyStatus(mode: BillingMode, sub: Sub): AgencyStatus {
  if (mode === "managed") return { label: "Managed by Yuvabe", tone: "brand" };
  if (!sub) return { label: "No plan", tone: "muted" };
  if (sub.status === "payment_due") return { label: "Payment due", tone: "bad" };
  if (sub.status === "cancelling") return { label: "Cancelled", tone: "muted" };
  if (sub.status === "created") return { label: "Waiting for the first payment", tone: "muted" };
  return { label: "Active", tone: "ok" };
}

type Run = { type: string; status: "running" | "succeeded" | "failed"; model_used: string | null; credits_charged: number | null; user_id: string | null; client_id: string | null; created_at: string; record_only?: boolean };

export type ActivityItem = { id: string; kind: "run" | "billing"; runType?: string; title: string; detail: string; at: string };

const n = (v: number) => Math.round(v).toLocaleString("en-IN");

/** Newest first, at most `limit`: the agency's AI runs and its billing changes, in plain words. */
export function recentActivity(
  runs: (Run & { id: string })[],
  log: BillingLogEntry[],
  names: { people: Map<string, string>; clients: Map<string, string>; models: Map<string, string> },
  limit = 6,
): ActivityItem[] {
  const fromRuns: ActivityItem[] = runs
    .filter((r) => !r.record_only)
    .map((r) => {
      const who = (r.user_id && names.people.get(r.user_id)) || "Someone";
      const client = r.client_id ? names.clients.get(r.client_id) : null;
      const what = runTypeLabel(r.type).toLowerCase();
      const title = r.status === "failed" ? `${who}'s ${what} failed` : r.status === "running" ? `${who} is making ${/^[aeiou]/.test(what) ? "an" : "a"} ${what}` : `${who} made ${/^[aeiou]/.test(what) ? "an" : "a"} ${what}`;
      const model = r.model_used ? names.models.get(r.model_used) ?? null : null;
      const credits = r.status === "failed" ? "credits given back" : r.credits_charged ? `${n(r.credits_charged)} credits` : null;
      return { id: `run:${r.id}`, kind: "run", runType: r.type, title: client ? `${title} for ${client}` : title, detail: [model, credits].filter(Boolean).join(" · "), at: r.created_at };
    });
  const fromLog: ActivityItem[] = log.map((e) => ({
    id: `log:${e.id}`,
    kind: "billing",
    title: describeBillingChange(e),
    detail: [e.actorName ?? "CreativeOS", e.reason].filter(Boolean).join(" · "),
    at: e.createdAt,
  }));
  return [...fromRuns, ...fromLog].sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

export type AgencyNotice = { tone: "bad" | "warn"; title: string; body: string };

const DAY_MS = 86_400_000;

/** What Yuvabe should know first about the agency, in Yuvabe's words; null when all is well. */
export function agencyNotice(s: UsageStanding, usedThisMonth: number, monthEnds: string): AgencyNotice | null {
  if (s.mode === "managed") {
    if (s.limit === null || s.limit <= 0 || usedThisMonth < s.limit) return null;
    return { tone: "bad", title: "This month's limit is used up", body: `AI runs are paused until the limit starts again on ${formatDay(todayIst(new Date(monthEnds)))}. Raise it on Billing to start them now.` };
  }
  const plan = s.plan;
  if (plan?.status === "payment_due") {
    const ends = plan.paymentDueSince ? formatDay(todayIst(new Date(new Date(plan.paymentDueSince).getTime() + PAYMENT_DUE_END_DAYS * DAY_MS))) : null;
    return { tone: "bad", title: "The last payment didn't go through", body: `AI runs are paused until the owner pays.${ends ? ` The plan ends on ${ends} if it stays unpaid.` : ""}` };
  }
  if (s.planRunning && s.summary.left <= 0) return { tone: "warn", title: "Credits are used up", body: "AI runs are paused until the owner tops up or the plan renews. You can also add credits on Billing." };
  return null;
}
