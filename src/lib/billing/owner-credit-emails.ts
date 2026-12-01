import "server-only";
import { claimOwnerEmail, listDueOwnerEmails, logOwnerEmails, releaseOwnerEmail, type DueOwnerEmail, type OwnerEmailLog } from "@/lib/db/owner-credit-emails";
import { sendEmail, type Email } from "@/lib/email/send";
import { appLink, freeCreditsEndingEmail, lowCreditsEmail } from "@/lib/email/templates";
import { freeCreditsEndedEmail, freeCreditsLowEmail, planStateOf } from "@/lib/email/credit-templates";
import { creditPercent } from "@/lib/admin/agencies-list";
import type { OpenGrant } from "./grants";
import { LOW_CREDITS_SHARE, summarizeBilling } from "./summary";

// Emails to a paying agency's owners from the hourly check (D596, migration 0105; D601, 0107):
//   - credits running low: 80% or more of the open credits used, once per credit period (until new
//     credits arrive: a renewal, a top-up, credits Yuvabe adds). An agency on free credits alone
//     gets the free-credits version, which asks it to pick a plan;
//   - free credits ending: 3 days before a free grant ends while the agency has no plan, once per
//     grant (a grant given with less than 3 days left was told in the welcome email);
//   - free credits ended: a free grant ended with credits unused, no plan and no other free credits
//     running, once per grant (Yuvabe ending it from Admin emails then and marks it told).
// A free-trial agency hears at most: 80% used (only while its free credits have more than 3 days
// left), then ending in 3 days, then ended. A plan started and not paid yet ("created": a closed
// Checkout, or a bank mandate waiting for its first charge) is never asked to pick a plan again.
// One read finds all of them for every agency. Each send is claimed in the database first, so two
// runs never send it twice; a failed send gives the claim back and the next run tries again.

/** The free-credits email goes this long before the grant ends. */
export const FREE_ENDING_NOTICE_HOURS = 72;
/** At most this many emails a run; the rest go next hour. */
const LIMIT = 200;

export type OwnerEmailReport = { lowCredits: number; freeEnding: number; freeEnded: number; failed: number };

/** Whether the agency's plan is running, so a top-up can be bought (as Billing's top-up section). */
function planRunning(s: DueOwnerEmail["subscription"], now: number): boolean {
  return !!s && (s.status === "active" || s.status === "cancelling") && !!s.currentPeriodEnd && new Date(s.currentPeriodEnd).getTime() > now;
}

/** The open grant with credits left that ends first. */
function soonestOf(grants: OpenGrant[]): { left: number; endsAt: string } | null {
  const g = grants.filter((x) => x.left > 0).sort((a, b) => a.endsAt.localeCompare(b.endsAt))[0];
  return g ? { left: g.left, endsAt: g.endsAt } : null;
}

/** The email and its billing_log row for one due item; null when Billing's rule says it isn't due. */
export function composeOwnerEmail(due: DueOwnerEmail, now = Date.now()): { email: Email; log: Record<string, unknown> } | null {
  if (due.kind === "low_credits") {
    const summary = summarizeBilling("plans", due.grants, due.subscription);
    const usedShare = summary.total > 0 ? (summary.total - summary.left) / summary.total : 0;
    // Billing shows "free" while free credits are left and no plan is paid for; the owner is still
    // told at 80%, and asked to pick a plan.
    const onFree = summary.state === "free" && usedShare >= LOW_CREDITS_SHARE;
    if (summary.state !== "low" && !onFree) return null;
    const usedPercent = creditPercent(summary.total - summary.left, summary.total);
    const soonest = soonestOf(due.grants);
    const log = { email: "low_credits", used_percent: usedPercent, left: summary.left, total: summary.total };
    const onlyFree = due.grants.every((g) => g.kind === "free" || g.left <= 0);
    const plan = planStateOf(due.subscription?.status);
    if (onFree && onlyFree) {
      // Ending within 3 days: the ending and ended emails say it, so this one waits (unclaimed; once
      // those credits end, the agency is no longer on free credits and this never goes).
      if (soonest && new Date(soonest.endsAt).getTime() - now <= FREE_ENDING_NOTICE_HOURS * 3_600_000) return null;
      return {
        email: freeCreditsLowEmail({
          to: due.to,
          agency: due.agency,
          usedPercent,
          left: summary.left,
          total: summary.total,
          soonest,
          plan: plan === "pending" ? "pending" : "none",
          link: appLink("/billing"),
          plansLink: appLink("/billing/plans"),
        }),
        log: { ...log, free: true },
      };
    }
    const onPlan = planRunning(due.subscription, now);
    const pending = !onPlan && plan === "pending";
    return {
      email: lowCreditsEmail({
        to: due.to,
        agency: due.agency,
        usedPercent,
        left: summary.left,
        total: summary.total,
        soonest,
        onPlan,
        pending,
        link: appLink(onPlan || pending ? "/billing" : "/billing/plans"),
      }),
      log,
    };
  }
  const grant = due.grants.find((g) => g.id === due.grantId);
  // Whole credits only: a fraction left over would read "0 credits".
  if (!grant || grant.left < 1) return null;
  const pending = planStateOf(due.subscription?.status) === "pending";
  if (due.kind === "free_ended") {
    return {
      email: freeCreditsEndedEmail({
        to: due.to,
        agency: due.agency,
        unused: grant.left,
        endsAt: grant.endsAt,
        plan: pending ? "pending" : "none",
        link: appLink("/billing"),
        plansLink: appLink("/billing/plans"),
      }),
      log: { email: "free_ended", grant_id: grant.id, unused: grant.left, ends_at: grant.endsAt },
    };
  }
  return {
    email: freeCreditsEndingEmail({ to: due.to, agency: due.agency, left: grant.left, endsAt: grant.endsAt, pending, link: appLink(pending ? "/billing" : "/billing/plans") }),
    log: { email: "free_ending", grant_id: grant.id, left: grant.left, ends_at: grant.endsAt },
  };
}

/** Sends every owner email due now. A failure on one never stops the others. */
export async function sendOwnerCreditEmails(now = Date.now()): Promise<OwnerEmailReport> {
  const report: OwnerEmailReport = { lowCredits: 0, freeEnding: 0, freeEnded: 0, failed: 0 };
  const sent: OwnerEmailLog[] = [];
  for (const due of await listDueOwnerEmails(LOW_CREDITS_SHARE, FREE_ENDING_NOTICE_HOURS, LIMIT)) {
    const built = composeOwnerEmail(due, now);
    if (!built) continue;
    let claimed: string | null = null;
    try {
      claimed = await claimOwnerEmail(due);
      if (!claimed) continue;
      const result = await sendEmail(built.email);
      if (!result.sent) throw new Error(`not sent: ${result.reason}`);
      sent.push({ orgId: due.orgId, after: built.log });
      if (due.kind === "low_credits") report.lowCredits += 1;
      else if (due.kind === "free_ended") report.freeEnded += 1;
      else report.freeEnding += 1;
    } catch (e) {
      report.failed += 1;
      console.error("[billing] owner email failed; tried again next hour", due.kind, due.orgId, e instanceof Error ? e.message : e);
      if (claimed) {
        await releaseOwnerEmail(due, claimed).catch((err) => console.error("[billing] owner email claim not given back", due.kind, due.orgId, err));
      }
    }
  }
  // The emails have gone; a log that can't be written is reported, never sent again.
  await logOwnerEmails(sent).catch((e) => console.error("[billing] owner email log not written", e));
  return report;
}
