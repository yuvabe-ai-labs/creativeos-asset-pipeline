"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, Clock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { meQueryOptions } from "@/hooks/queries/me";
import type { PaidCheckout } from "@/hooks/use-billing-checkout";
import { billingKey } from "@/lib/billing/summary";
import { safeReturnPath } from "@/lib/billing/return-path";
import { doneCopy, donePhase, hasLanded } from "@/lib/billing/checkout-done";

/** How often the dialog re-reads while it waits, and how long before it stops waiting on screen. */
const EVERY_MS = 2_000;
const GIVE_UP_MS = 60_000;


// After Checkout says a payment was made (D600): "Confirming" until the plan or credits show,
// then what the owner has now and the way back to work. The wait re-reads the owner's billing
// (/api/me, the same query the header shows) every 2 seconds and stops as soon as it changes; after
// a minute it stops waiting on screen and says the credits follow (the webhook, the hourly and
// nightly checks still record them). Nothing here changes a balance; it only shows what is stored.
export function CheckoutDoneDialog({ paid, onClose }: { paid: PaidCheckout | null; onClose: () => void }) {
  if (!paid) return null;
  // Keyed per payment, so each one starts its own minute and its own wait.
  return <DoneDialog key={paid.id} paid={paid} onClose={onClose} />;
}

function DoneDialog({ paid, onClose }: { paid: PaidCheckout; onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const from = safeReturnPath(useSearchParams()?.get("from"));
  const [gaveUp, setGaveUp] = useState(false);
  const refreshedFor = useRef<string | null>(null);

  const me = useQuery({
    ...meQueryOptions(),
    refetchInterval: (q) => {
      const b = q.state.data?.billing;
      const now = b && "state" in b ? billingKey(b) : null;
      return !gaveUp && (now === null || now === paid.before) ? EVERY_MS : false;
    },
  });
  const billing = me.data?.billing;
  const current = billing && "state" in billing ? billing : null;
  // With nothing to compare against (billing not read before paying), trust the server's own record.
  const landed = hasLanded(paid, current);

  useEffect(() => {
    const t = setTimeout(() => setGaveUp(true), GIVE_UP_MS);
    return () => clearTimeout(t);
  }, []);

  // Once it lands, re-render the server page underneath once, so the plan and credits there agree.
  const key = current ? billingKey(current) : null;
  useEffect(() => {
    if (landed && key && key !== refreshedFor.current) {
      refreshedFor.current = key;
      router.refresh();
    }
  }, [landed, key, router]);
  const phase = donePhase(paid, current, gaveUp);
  const { title, body } = doneCopy(paid, current, phase);
  const Icon = phase === "confirming" ? Loader2 : phase === "slow" ? Clock : CircleCheck;
  const onUsage = pathname === "/billing";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex size-10 items-center justify-center rounded-full border bg-muted">
            <Icon className={phase === "confirming" ? "size-5 animate-spin text-muted-foreground" : "size-5 text-primary"} strokeWidth={1.5} aria-hidden />
          </div>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription role="status">{body}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          {onUsage ? (
            <Button variant="outline" onClick={onClose}>Close</Button>
          ) : (
            <Button variant="outline" nativeButton={false} render={<Link href={from ? `/billing?from=${encodeURIComponent(from)}` : "/billing"} onClick={onClose} />}>See usage</Button>
          )}
          <Button nativeButton={false} render={<Link href={from ?? "/"} onClick={onClose} />}>{from ? "Back to where you were" : "Back to your clients"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
