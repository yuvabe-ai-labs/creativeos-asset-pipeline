import { apiError, apiOk, withAccess } from "@/lib/api/route-helpers";
import { verifyCheckoutSignature } from "@/lib/billing/razorpay";
import { settleOrderNow } from "@/lib/billing/reconcile";

type ConfirmBody = { orderId?: unknown; paymentId?: unknown; signature?: unknown };

// Checks Checkout's signature so the page can say "payment received" (D581), then asks Razorpay
// about this order and records a captured payment (D600), so the credits show without waiting for
// the order.paid webhook. Only Razorpay's answer adds credits, once, whichever path is first.
export async function POST(req: Request) {
  return withAccess(req, { need: "view_credits" }, async (_caller, orgId) => {
    const body = (await req.json().catch(() => null)) as ConfirmBody | null;
    const { orderId, paymentId, signature } = body ?? {};
    if (typeof orderId !== "string" || !orderId || typeof paymentId !== "string" || !paymentId || typeof signature !== "string" || !signature) {
      return apiError("Missing payment details.", 400);
    }
    if (!verifyCheckoutSignature(orderId, paymentId, signature)) return apiError("The payment couldn't be confirmed.", 400);
    return apiOk({ received: true, settled: await settleOrderNow(orgId, orderId) });
  });
}
