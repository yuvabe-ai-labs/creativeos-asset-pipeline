// What the dialog after paying says (D600): pure, so each state is tested on its own.
import { billingKey, type OwnerBillingSummary } from "./summary";

export type DonePaid = { kind: "plan" | "topup" | "approval"; label: string; credits: number | null; before: string | null; settled: boolean };
export type DonePhase = "confirming" | "done" | "slow";

const n = (v: number) => Math.round(v).toLocaleString("en-IN");

/** Landed once the agency's billing differs from before the payment; with nothing to compare
 *  against (billing not read before paying), the server's own record says so. */
export function hasLanded(paid: DonePaid, current: OwnerBillingSummary | null): boolean {
  if (!current) return false;
  return paid.before === null ? paid.settled : billingKey(current) !== paid.before;
}

export function donePhase(paid: DonePaid, current: OwnerBillingSummary | null, gaveUp: boolean): DonePhase {
  return hasLanded(paid, current) ? "done" : gaveUp ? "slow" : "confirming";
}

export function doneCopy(paid: DonePaid, current: OwnerBillingSummary | null, phase: DonePhase): { title: string; body: string } {
  if (phase === "confirming") return { title: "Confirming your payment", body: "This usually takes a few seconds. You can close this; your credits are added either way." };
  if (phase === "slow") return { title: "Your payment went through", body: "Your credits will show here in a few minutes. You don't need to pay again." };
  const title = paid.kind === "topup" ? `${n(paid.credits ?? 0)} credits added` : paid.kind === "approval" ? "New price approved" : `${paid.label} is active`;
  return { title, body: current ? `You have ${n(current.left)} credits to use.` : "Your credits are ready to use." };
}
