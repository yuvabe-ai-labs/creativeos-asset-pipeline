"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { invalidateMe } from "@/hooks/queries/me";
import { useIdentity } from "@/hooks/use-identity";
import { billingKey } from "@/lib/billing/summary";
import type { DonePaid } from "@/lib/billing/checkout-done";
import { useApproveNewPrice, useConfirmSubscription, useConfirmTopUp, useStartTopUp, useSubscribe } from "@/hooks/queries/billing";
import { approvedText } from "@/lib/billing/price-approval-copy";
import { CHECKOUT_LOAD_FAILED, loadCheckout, openCheckout, type CheckoutSuccess, type SubscriptionCheckoutSuccess } from "@/lib/billing/load-checkout";
import { ApiError } from "@/services/read-json";

// The two payment flows in Razorpay Checkout (D580, D581), shared by every screen that buys: start
// on the server, open Checkout, then confirm: the server checks the signature and asks Razorpay
// about the payment, recording it if Razorpay says it went through (D600). The done dialog then
// follows it until the plan or credits show (`paid`), so success is never claimed before it is so.

export type CheckoutStatus = { tone: "info" | "ok" | "error"; text: string } | null;

/** Where a payment is: getting it ready (the server and the payment window's script), the payment
 *  window open, or checking a payment it reported. The hand-off screen covers the first and last. */
export type CheckoutStage = "starting" | "paying" | "confirming" | null;

/** A payment Checkout reported as made, followed by the done dialog until it shows (D600).
 *  `before` is the agency's billing as it was when the payment started; any change means it landed. */
export type PaidCheckout = DonePaid & { id: string };

const RECEIVED = "Payment received. Your credits are added as soon as it's confirmed, usually within a minute.";
const NOT_CONFIRMED = "We couldn't confirm the payment here. If you were charged, your credits are still added once it's confirmed.";
const CLOSED = "Payment window closed. Nothing was charged.";

function plainError(e: unknown, fallback: string): string {
  const ours = e instanceof ApiError || (e instanceof Error && e.message === CHECKOUT_LOAD_FAILED);
  return ours ? (e as Error).message : fallback;
}

export function useBillingCheckout() {
  const router = useRouter();
  const subscribe = useSubscribe();
  const confirmSubscription = useConfirmSubscription();
  const startTopUp = useStartTopUp();
  const confirmTopUp = useConfirmTopUp();
  const approve = useApproveNewPrice();
  const [status, setStatus] = useState<CheckoutStatus>(null);
  const [paid, setPaid] = useState<PaidCheckout | null>(null);
  const queryClient = useQueryClient();
  const { billing } = useIdentity();
  const before = billing && "state" in billing ? billingKey(billing) : null;

  /** Checkout said paid: show the done dialog, and re-read now when the server already recorded it. */
  function followPayment(next: Omit<PaidCheckout, "before" | "id">) {
    setPaid({ ...next, before, id: `${next.kind}:${Date.now()}` });
    if (next.settled) void invalidateMe(queryClient);
    router.refresh();
  }
  const [stage, setStage] = useState<CheckoutStage>(null);
  // What the person clicked (a price id, or "approve"), so only that button says it's opening.
  const [target, setTarget] = useState<string | null>(null);
  const busy = stage !== null || subscribe.isPending || confirmSubscription.isPending || startTopUp.isPending || confirmTopUp.isPending || approve.isPending;

  // Load the payment window's script with the page, so a click waits only for the server.
  useEffect(() => {
    loadCheckout().catch(() => {});
  }, []);

  function begin(what: string) {
    setStatus(null);
    setTarget(what);
    setStage("starting");
  }
  function end() {
    setStage(null);
    setTarget(null);
  }

  const dismiss = () => {
    end();
    setStatus((s) => s ?? { tone: "info", text: CLOSED });
  };

  /** Subscribe to a monthly plan. */
  async function buyPlan(priceId: string, label: string) {
    begin(priceId);
    try {
      const [started] = await Promise.all([subscribe.mutateAsync(priceId), loadCheckout()]);
      setStage("paying");
      openCheckout(
        {
          key: started.keyId,
          subscription_id: started.subscriptionId,
          name: "CreativeOS",
          description: `${label}, monthly`,
          handler: async (r: SubscriptionCheckoutSuccess) => {
            setStage("confirming");
            try {
              const confirmed = await confirmSubscription.mutateAsync({ subscriptionId: r.razorpay_subscription_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature });
              setStatus({ tone: "ok", text: RECEIVED });
              followPayment({ kind: "plan", label, credits: null, settled: confirmed.settled });
            } catch {
              setStatus({ tone: "error", text: NOT_CONFIRMED });
              router.refresh();
            } finally {
              end();
            }
          },
          modal: { ondismiss: dismiss },
        },
        () => setStatus({ tone: "error", text: "The payment didn't go through. Try again or use another method." }),
      );
    } catch (e) {
      end();
      setStatus({ tone: "error", text: plainError(e, "Could not start the plan.") });
    }
  }

  /** Buy a top-up pack. */
  async function buyTopUp(priceId: string) {
    begin(priceId);
    try {
      const [order] = await Promise.all([startTopUp.mutateAsync(priceId), loadCheckout()]);
      setStage("paying");
      openCheckout(
        {
          key: order.keyId,
          order_id: order.orderId,
          amount: order.amountPaise,
          currency: "INR",
          name: "CreativeOS",
          description: order.name,
          handler: async (r: CheckoutSuccess) => {
            setStage("confirming");
            try {
              const confirmed = await confirmTopUp.mutateAsync({ orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature });
              setStatus({ tone: "ok", text: RECEIVED });
              followPayment({ kind: "topup", label: order.name, credits: order.credits, settled: confirmed.settled });
            } catch {
              setStatus({ tone: "error", text: NOT_CONFIRMED });
              router.refresh();
            } finally {
              end();
            }
          },
          modal: { ondismiss: dismiss },
        },
        () => setStatus({ tone: "error", text: "The payment didn't go through. No credits were added." }),
      );
    } catch (e) {
      end();
      setStatus({ tone: "error", text: plainError(e, "Could not start the payment.") });
    }
  }

  /** Approve a new price (D595): Checkout authorises the new subscription with a small refunded
   *  check; the first payment is on the day it starts. `amountMinor` is the new price before GST. */
  async function approvePrice(amountMinor: number) {
    begin("approve");
    try {
      const [started] = await Promise.all([approve.mutateAsync(), loadCheckout()]);
      setStage("paying");
      openCheckout(
        {
          key: started.keyId,
          subscription_id: started.subscriptionId,
          name: "CreativeOS",
          description: "Approve the new price",
          handler: async (r: SubscriptionCheckoutSuccess) => {
            setStage("confirming");
            try {
              await confirmSubscription.mutateAsync({ subscriptionId: r.razorpay_subscription_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature });
              setStatus({ tone: "ok", text: approvedText({ amountMinor, startsAt: started.startsAt }) });
            } catch {
              setStatus({ tone: "error", text: "We couldn't confirm the approval here. If it went through, this page shows it within a few minutes." });
            } finally {
              end();
              router.refresh();
            }
          },
          modal: { ondismiss: dismiss },
        },
        () => setStatus({ tone: "error", text: "The check didn't go through. Try again or use another method." }),
      );
    } catch (e) {
      end();
      setStatus({ tone: "error", text: plainError(e, "Could not start the approval.") });
    }
  }

  return { buyPlan, buyTopUp, approvePrice, busy, stage, target, status, setStatus, paid, closePaid: () => setPaid(null) };
}
