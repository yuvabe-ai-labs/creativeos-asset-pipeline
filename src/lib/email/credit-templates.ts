import type { GrantKind } from "@/lib/billing/grants";
import type { Email } from "./send";
import { compose, credits, DAY_NOTE, lastDay } from "./templates";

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

const PICK_PLAN = "Pick a plan";
const shortDay = (endsAt: string) => lastDay(endsAt).replace(/ \d{4}$/, "");

type Soonest = { left: number; endsAt: string } | null;

/** "They can be used until 3 Dec 2026." or, when more than one end date is open, how many end first. */
function endsLine(left: number, soonest: Soonest): string {
  if (!soonest) return "";
  return soonest.left >= left
    ? ` They can be used until ${lastDay(soonest.endsAt)}.`
    : ` ${credits(soonest.left)} of them can be used until ${lastDay(soonest.endsAt)}.`;
}

/** 80% or more of an agency's free credits used, with no plan (D601). Once per credit period, with
 *  the low-credits email (0105). */
export function freeCreditsLowEmail(a: {
  to: string[];
  agency: string;
  usedPercent: number;
  left: number;
  total: number;
  soonest: Soonest;
  link: string;
}): Email {
  return compose({
    to: a.to,
    subject: `You've used ${a.usedPercent}% of your free credits`,
    preview: `${credits(a.left)} free credits left for ${a.agency}.`,
    heading: "Your free credits are running low",
    lines: [
      `${a.agency} has used ${a.usedPercent}% of its free credits. ${credits(a.left)} of ${credits(a.total)} are left.${endsLine(a.left, a.soonest)}`,
      "Pick a plan to keep making things once they run out. A plan adds new credits every month, on top of any free credits still left.",
    ],
    action: { label: PICK_PLAN, link: a.link },
    note: a.soonest ? DAY_NOTE : undefined,
  });
}

/** A free grant ended with credits unused and no plan (D601), from the hourly check, once per grant. */
export function freeCreditsEndedEmail(a: { to: string[]; agency: string; unused: number; endsAt: string; link: string }): Email {
  return compose({
    to: a.to,
    subject: "Your free credits have ended",
    preview: `${credits(a.unused)} unused free credits can't be used any more.`,
    heading: "Your free credits have ended",
    lines: [
      `The free credits for ${a.agency} could be used until ${lastDay(a.endsAt)}. ${credits(a.unused)} of them were not used, and they can't be used any more.`,
      "Everything you made is still in CreativeOS. Pick a plan to keep making things.",
    ],
    action: { label: PICK_PLAN, link: a.link },
  });
}

/** Yuvabe added free or extra credits from Admin (D601). */
export function creditsAddedEmail(a: {
  to: string[];
  agency: string;
  kind: "free" | "admin";
  amount: number;
  endsAt: string;
  onPlan: boolean;
  link: string;
}): Email {
  const words = a.kind === "free" ? "free credits" : "credits";
  const lines = [`Yuvabe added ${credits(a.amount)} ${words} to ${a.agency}. They can be used until ${lastDay(a.endsAt)}.`];
  if (a.kind === "free" && !a.onPlan) lines.push("When you're ready, pick a plan to get new credits every month.");
  return compose({
    to: a.to,
    subject: `${credits(a.amount)} ${words} added for ${a.agency}`,
    preview: `They can be used until ${lastDay(a.endsAt)}.`,
    heading: a.kind === "free" ? "Free credits added" : "Credits added",
    lines,
    action: { label: "Open Billing", link: a.link },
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
  onPlan: boolean;
  /** /billing; /billing/plans is used instead when the owner is asked to pick a plan. */
  link: string;
  plansLink: string;
}): Email {
  const words = KIND_WORDS[a.kind];
  const later = new Date(a.toEndsAt).getTime() > new Date(a.fromEndsAt).getTime();
  const nudge = !later && a.kind === "free" && !a.onPlan;
  const lines = [
    `The ${words} for ${a.agency} can now be used until ${lastDay(a.toEndsAt)}, instead of ${lastDay(a.fromEndsAt)}. ${credits(a.left)} of them are left.`,
  ];
  if (nudge) lines.push("Pick a plan before then to keep making things.");
  const title = later ? `More time to use your ${words}` : `Your ${words} now end sooner`;
  return compose({
    to: a.to,
    subject: title,
    preview: `They can now be used until ${shortDay(a.toEndsAt)}.`,
    heading: title,
    lines,
    action: nudge ? { label: PICK_PLAN, link: a.plansLink } : { label: "Open Billing", link: a.link },
    note: DAY_NOTE,
  });
}

/** Yuvabe ended a grant now, with credits unused on it (D601). */
export function creditsEndedNowEmail(a: {
  to: string[];
  agency: string;
  kind: GrantKind;
  unused: number;
  onPlan: boolean;
  link: string;
  plansLink: string;
}): Email {
  const words = KIND_WORDS[a.kind];
  const nudge = a.kind === "free" && !a.onPlan;
  return compose({
    to: a.to,
    subject: `Your ${words} have ended`,
    preview: `${credits(a.unused)} unused credits can't be used any more.`,
    heading: `Your ${words} have ended`,
    lines: [
      `Yuvabe ended the ${words} for ${a.agency} today. ${credits(a.unused)} credits on them were not used, and they can't be used any more.`,
      nudge ? "Everything you made is still in CreativeOS. Pick a plan to keep making things." : "Everything you made is still in CreativeOS.",
    ],
    action: nudge ? { label: PICK_PLAN, link: a.plansLink } : { label: "Open Billing", link: a.link },
  });
}

/** Yuvabe took back some or all of the unused credits on a grant (D601). */
export function creditsTakenBackEmail(a: {
  to: string[];
  agency: string;
  kind: GrantKind;
  taken: number;
  left: number;
  endsAt: string;
  link: string;
}): Email {
  const words = KIND_WORDS[a.kind];
  const rest = a.left > 0 ? ` ${credits(a.left)} of them are left, and they can be used until ${lastDay(a.endsAt)}.` : " None of them are left.";
  return compose({
    to: a.to,
    subject: `${credits(a.taken)} credits removed from ${a.agency}`,
    preview: a.left > 0 ? `${credits(a.left)} ${words} are left.` : `No ${words} are left.`,
    heading: "Credits removed",
    lines: [`Yuvabe removed ${credits(a.taken)} of the ${words} for ${a.agency}.${rest}`],
    action: { label: "Open Billing", link: a.link },
    note: a.left > 0 ? DAY_NOTE : undefined,
  });
}
