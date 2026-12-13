import type { GrantKind } from "@/lib/billing/grants";
import type { Email } from "./send";
import { compose, credits, DAY_NOTE, lastDay, PENDING_LINE } from "./templates";

// The owners' emails about free and added credits (D601), one per case, on the same card as every
// other email. Every date is the last day the credits work, and the note says the day ends at
// midnight India time, the way credits are stored (dates.ts). Yuvabe's reason for a change stays
// in the billing log; it is never put in an email.

/** How a grant is named in a sentence. */
export const KIND_WORDS: Record<GrantKind, string> = {
  free: "free credits",
  admin: "extra credits",
  plan: "plan credits",
  topup: "top-up credits",
};

/** Where the agency stands on a plan, for the line that asks it to pick one:
 *  - none: no plan;
 *  - pending: a plan started at Checkout and not paid yet ("created"). A closed Checkout and a bank
 *    mandate waiting for its first charge look the same, so it is never told to pick again;
 *  - paid: on a plan (active, cancelling, payment due). */
export type PlanState = "none" | "pending" | "paid";

/** The state from the live subscription's status, as Billing reads it (summary.ts). */
export function planStateOf(status: string | null | undefined): PlanState {
  if (!status) return "none";
  return status === "created" ? "pending" : "paid";
}

type Links = { link: string; plansLink: string };
type Nudge = { line: string; action: { label: string; link: string } } | null;

/** The plan line and button: `noPlan` without a plan, the pending line while one isn't paid yet,
 *  nothing on a plan. */
function nudgeFor(plan: PlanState, noPlan: string, links: Links): Nudge {
  if (plan === "none") return { line: noPlan, action: { label: "Pick a plan", link: links.plansLink } };
  if (plan === "pending") return { line: PENDING_LINE, action: { label: "Open Billing", link: links.link } };
  return null;
}

const OPEN_BILLING = (link: string) => ({ label: "Open Billing", link });
const shortDay = (endsAt: string) => lastDay(endsAt).replace(/ \d{4}$/, "");

type Soonest = { left: number; endsAt: string } | null;

/** "They can be used until 3 Dec 2026." or, when more than one end date is open, how many end first. */
function endsLine(left: number, soonest: Soonest): string {
  if (!soonest) return "";
  return soonest.left >= left
    ? ` They can be used until ${lastDay(soonest.endsAt)}.`
    : ` ${credits(soonest.left)} of them can be used until ${lastDay(soonest.endsAt)}.`;
}

/** 80% or more of an agency's free credits used, before a paid plan (D601). Once per credit period,
 *  with the low-credits email (0105). */
export function freeCreditsLowEmail(a: {
  to: string[];
  agency: string;
  usedPercent: number;
  left: number;
  total: number;
  soonest: Soonest;
  plan: Exclude<PlanState, "paid">;
} & Links): Email {
  const nudge = nudgeFor(a.plan, "Pick a plan to keep making things once they run out. A plan adds new credits every month, on top of any free credits still left.", a)!;
  return compose({
    to: a.to,
    subject: `You've used ${a.usedPercent}% of your free credits`,
    preview: `${credits(a.left)} free credits left for ${a.agency}.`,
    heading: "Your free credits are running low",
    lines: [`${a.agency} has used ${a.usedPercent}% of its free credits. ${credits(a.left)} of ${credits(a.total)} are left.${endsLine(a.left, a.soonest)}`, nudge.line],
    action: nudge.action,
    note: a.soonest ? DAY_NOTE : undefined,
  });
}

/** A free grant ended with credits unused, before a paid plan (D601), from the hourly check, once
 *  per grant. */
export function freeCreditsEndedEmail(a: { to: string[]; agency: string; unused: number; endsAt: string; plan: Exclude<PlanState, "paid"> } & Links): Email {
  const nudge = nudgeFor(a.plan, "Pick a plan to keep making things.", a)!;
  return compose({
    to: a.to,
    subject: "Your free credits have ended",
    preview: `${credits(a.unused)} unused free credits can't be used any more.`,
    heading: "Your free credits have ended",
    lines: [
      `The free credits for ${a.agency} could be used until ${lastDay(a.endsAt)}. ${credits(a.unused)} of them were not used, and they can't be used any more.`,
      `Everything you made is still in CreativeOS. ${nudge.line}`,
    ],
    action: nudge.action,
  });
}

/** Yuvabe added free or extra credits from Admin (D601). */
export function creditsAddedEmail(a: {
  to: string[];
  agency: string;
  kind: "free" | "admin";
  amount: number;
  endsAt: string;
  plan: PlanState;
  link: string;
}): Email {
  const words = a.kind === "free" ? "free credits" : "credits";
  const lines = [`Yuvabe added ${credits(a.amount)} ${words} to ${a.agency}. They can be used until ${lastDay(a.endsAt)}.`];
  // A gentle nudge only: these credits are a gift, and the owner may be mid-way through paying.
  if (a.kind === "free" && a.plan === "none") lines.push("When you're ready, pick a plan to get new credits every month.");
  return compose({
    to: a.to,
    subject: `${credits(a.amount)} ${words} added for ${a.agency}`,
    preview: `They can be used until ${lastDay(a.endsAt)}.`,
    heading: a.kind === "free" ? "Free credits added" : "Credits added",
    lines,
    action: OPEN_BILLING(a.link),
    note: DAY_NOTE,
  });
}

/** Yuvabe moved the last day of a grant that still has credits left (D601): later or sooner. */
export function creditsEndChangedEmail(a: {
  to: string[];
  agency: string;
  kind: GrantKind;
  left: number;
  fromEndsAt: string;
  toEndsAt: string;
  plan: PlanState;
} & Links): Email {
  const words = KIND_WORDS[a.kind];
  const later = new Date(a.toEndsAt).getTime() > new Date(a.fromEndsAt).getTime();
  const nudge = !later && a.kind === "free" ? nudgeFor(a.plan, "Pick a plan before then to keep making things.", a) : null;
  const lines = [
    `The ${words} for ${a.agency} can now be used until ${lastDay(a.toEndsAt)}, instead of ${lastDay(a.fromEndsAt)}. ${credits(a.left)} of them are left.`,
  ];
  if (nudge) lines.push(nudge.line);
  const title = later ? `More time to use your ${words}` : `Your ${words} now end sooner`;
  return compose({
    to: a.to,
    subject: title,
    preview: `They can now be used until ${shortDay(a.toEndsAt)}.`,
    heading: title,
    lines,
    action: nudge?.action ?? OPEN_BILLING(a.link),
    note: DAY_NOTE,
  });
}

/** Yuvabe ended a grant now, with credits unused on it (D601). */
export function creditsEndedNowEmail(a: {
  to: string[];
  agency: string;
  kind: GrantKind;
  unused: number;
  plan: PlanState;
} & Links): Email {
  const words = KIND_WORDS[a.kind];
  const nudge = a.kind === "free" ? nudgeFor(a.plan, "Pick a plan to keep making things.", a) : null;
  return compose({
    to: a.to,
    subject: `Your ${words} have ended`,
    preview: `${credits(a.unused)} unused credits can't be used any more.`,
    heading: `Your ${words} have ended`,
    lines: [
      `Yuvabe ended the ${words} for ${a.agency} today. ${credits(a.unused)} credits on them were not used, and they can't be used any more.`,
      nudge ? `Everything you made is still in CreativeOS. ${nudge.line}` : "Everything you made is still in CreativeOS.",
    ],
    action: nudge?.action ?? OPEN_BILLING(a.link),
  });
}

/** Yuvabe took back some or all of the unused credits on a grant (D601). Free credits all taken
 *  back, before a paid plan, get the plan line too. */
export function creditsTakenBackEmail(a: {
  to: string[];
  agency: string;
  kind: GrantKind;
  taken: number;
  left: number;
  endsAt: string;
  plan: PlanState;
} & Links): Email {
  const words = KIND_WORDS[a.kind];
  const rest = a.left > 0 ? ` ${credits(a.left)} of them are left, and they can be used until ${lastDay(a.endsAt)}.` : " None of them are left.";
  const nudge = a.kind === "free" && a.left <= 0 ? nudgeFor(a.plan, "Pick a plan to keep making things.", a) : null;
  const lines = [`Yuvabe removed ${credits(a.taken)} of the ${words} for ${a.agency}.${rest}`];
  if (nudge) lines.push(nudge.line);
  return compose({
    to: a.to,
    subject: `${credits(a.taken)} credits removed from ${a.agency}`,
    preview: a.left > 0 ? `${credits(a.left)} ${words} are left.` : `No ${words} are left.`,
    heading: "Credits removed",
    lines,
    action: nudge?.action ?? OPEN_BILLING(a.link),
    note: a.left > 0 ? DAY_NOTE : undefined,
  });
}
