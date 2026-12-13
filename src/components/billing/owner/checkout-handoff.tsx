"use client";

import { Loader2, ShieldCheck } from "lucide-react";
import type { CheckoutStage } from "@/hooks/use-billing-checkout";

const COPY = {
  starting: { title: "Opening secure payment", detail: "The payment window opens in a moment. Please keep this page open." },
  confirming: { title: "Confirming your payment", detail: "This takes a few seconds. Please keep this page open." },
} as const;

/** It fades in only after this wait, so a quick start never flashes it. */
const WAIT = { animationDelay: "400ms", animationFillMode: "both" } as const;

/**
 * The calm screen between a click and the payment window, and between paying and the done dialog,
 * so the page never looks stuck. Hidden while the payment window is open (it has its own loader).
 */
export function CheckoutHandoff({ stage }: { stage: CheckoutStage }) {
  if (stage !== "starting" && stage !== "confirming") return null;
  const copy = COPY[stage];
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-background/70 p-6 backdrop-blur-sm animate-in fade-in-0 duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]" style={WAIT}>
      <div role="status" aria-live="polite" className="flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border bg-card px-6 py-7 text-center shadow-lg animate-in fade-in-0 slide-in-from-bottom-1 duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]" style={WAIT}>
        <Loader2 aria-hidden strokeWidth={1.5} className="size-6 animate-spin text-primary" />
        <p className="font-display text-base font-semibold tracking-tight">{copy.title}</p>
        <p className="text-sm text-muted-foreground">{copy.detail}</p>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck aria-hidden strokeWidth={1.5} className="size-3.5" />
          Payments are encrypted. We never see your card details.
        </p>
      </div>
    </div>
  );
}
