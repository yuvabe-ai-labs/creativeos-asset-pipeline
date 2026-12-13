import { apiError, apiOk, withAccess } from "@/lib/api/route-helpers";
import { verifySubscriptionSignature } from "@/lib/billing/razorpay";
import { settleSubscriptionNow } from "@/lib/billing/reconcile";

type ConfirmBody = { paymentId?: unknown; subscriptionId?: unknown; signature?: unknown };

// Checks Checkout's signature so the page can say "payment received" (D580), then asks Razorpay
// about this subscription and records what Razorpay says (D600), so the plan shows without waiting
// for the webhook. The browser's word is never trusted: only Razorpay's answer changes a balance,
// through the same once-only functions as the webhook. `settled` false just means not yet.
export async function POST(req: Request) {
  return withAccess(req, { need: "view_credits" }, async (_caller, orgId) => {
    const body = (await req.json().catch(() => null)) as ConfirmBody | null;
    const { paymentId, subscriptionId, signature } = body ?? {};
    if (typeof paymentId !== "string" || !paymentId || typeof subscriptionId !== "string" || !subscriptionId || typeof signature !== "string" || !signature) {
      return apiError("Missing payment details.", 400);
    }
    if (!verifySubscriptionSignature(paymentId, subscriptionId, signature)) return apiError("The payment couldn't be confirmed.", 400);
    return apiOk({ received: true, settled: await settleSubscriptionNow(orgId, subscriptionId) });
  });
}
