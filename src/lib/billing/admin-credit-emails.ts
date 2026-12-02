import "server-only";
import { setGrantTold, type GrantSnapshot } from "@/lib/db/billing-admin";
import { getLiveSubscription } from "@/lib/db/billing-subscriptions";
import { logOwnerEmails } from "@/lib/db/owner-credit-emails";
import { sendEmail, type Email } from "@/lib/email/send";
import { appLink } from "@/lib/email/templates";
import { creditsAddedEmail, creditsEndChangedEmail, creditsEndedNowEmail, creditsTakenBackEmail, planStateOf, type PlanState } from "@/lib/email/credit-templates";
import { endsAtFromDay } from "./dates";
import { FREE_ENDING_NOTICE_HOURS } from "./owner-credit-emails";
import { ownersOf } from "./owners";

// The owners hear about every change Yuvabe makes to their credits from Admin (D601): credits
// added, a last day moved, credits ended now, credits taken back. Best effort: the change is saved
// before this runs, and an email that can't go is logged, never retried here. An ended free grant
// left untold is picked up by the hourly check (0107); a moved end resets the 3-day reminder so it
// comes again before the new day, unless this email already said the day is that close. A managed
// agency's credits aren't used (it has a monthly limit), so it is never emailed about them.

const NOTICE_MS = FREE_ENDING_NOTICE_HOURS * 60 * 60 * 1000;

/** Where the agency stands on a plan (none, started and not paid yet, paid). */
async function planOf(orgId: string): Promise<PlanState> {
  const live = await getLiveSubscription(orgId);
  return planStateOf(live?.status);
}

/** Sends one email to the owners and logs it. True when it went. */
async function tell(orgId: string, build: (who: { agency: string; to: string[] }, plan: PlanState) => Email | null, log: Record<string, unknown>): Promise<boolean> {
  try {
    const [owners, plan] = await Promise.all([ownersOf(orgId), planOf(orgId)]);
    if (!owners || owners.billingMode !== "plans") return false;
    const who = { agency: owners.agency, to: owners.to };
    const email = build(who, plan);
    if (!email) return false;
    const result = await sendEmail(email);
    if (!result.sent) {
      console.warn("[billing] owner not emailed about a credit change", orgId, log.email, result.reason);
      return false;
    }
    await logOwnerEmails([{ orgId, after: log }]).catch((e) => console.error("[billing] owner email log not written", orgId, e));
    return true;
  } catch (e) {
    console.error("[billing] could not email the owner about a credit change", orgId, log.email, e);
    return false;
  }
}

export async function tellCreditsAdded(orgId: string, kind: "free" | "admin", amount: number, day: string): Promise<void> {
  const endsAt = endsAtFromDay(day);
  await tell(
    orgId,
    (who, plan) => creditsAddedEmail({ ...who, kind, amount, endsAt, plan, link: appLink("/billing") }),
    { email: "credits_added", kind, credits: amount, ends_at: endsAt },
  );
}

/** `day: null` is End now. `before` is the grant as it was before the change. */
export async function tellEndChanged(before: GrantSnapshot, day: string | null, now = Date.now()): Promise<void> {
  // Whole credits only: a fraction left over would read "0 credits".
  const left = Math.floor(Math.max(before.credits - before.used, 0));
  if (day === null) {
    if (left < 1) return;
    const sent = await tell(
      before.orgId,
      (who, plan) => creditsEndedNowEmail({ ...who, kind: before.kind, unused: left, plan, link: appLink("/billing"), plansLink: appLink("/billing/plans") }),
      { email: "ended_now", kind: before.kind, grant_id: before.id, unused: left },
    );
    if (sent && before.kind === "free") await setGrantTold(before.id, { endedToldAt: new Date(now).toISOString() }).catch((e) => console.error("[billing] grant not marked told", before.id, e));
    return;
  }
  const toEndsAt = endsAtFromDay(day);
  // Saved with the same last day: nothing changed for the owners.
  if (new Date(toEndsAt).getTime() === new Date(before.endsAt).getTime()) return;
  const sent =
    left >= 1 &&
    (await tell(
      before.orgId,
      (who, plan) =>
        creditsEndChangedEmail({ ...who, kind: before.kind, left, fromEndsAt: before.endsAt, toEndsAt, plan, link: appLink("/billing"), plansLink: appLink("/billing/plans") }),
      { email: "end_changed", kind: before.kind, grant_id: before.id, ends_at: toEndsAt },
    ));
  if (before.kind !== "free") return;
  // The 3-day reminder: told already when this email went and said the new day is that close;
  // otherwise the hourly check sends it before the new day (or now, when the email failed).
  const close = new Date(toEndsAt).getTime() - now <= NOTICE_MS;
  const endingWarnedAt = close && sent ? new Date(now).toISOString() : null;
  await setGrantTold(before.id, { endingWarnedAt, endedToldAt: null }).catch((e) => console.error("[billing] grant reminder not reset", before.id, e));
}

export async function tellTakenBack(before: GrantSnapshot, taken: number): Promise<void> {
  // Whole credits only, as above: a fraction left reads as none left.
  const left = Math.floor(Math.max(before.credits - before.used - taken, 0));
  await tell(
    before.orgId,
    (who, plan) => creditsTakenBackEmail({ ...who, kind: before.kind, taken, left, endsAt: before.endsAt, plan, link: appLink("/billing"), plansLink: appLink("/billing/plans") }),
    { email: "taken_back", kind: before.kind, grant_id: before.id, taken },
  );
}
