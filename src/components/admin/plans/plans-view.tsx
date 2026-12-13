"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NeedsALookCard } from "@/components/admin/models/needs-a-look-card";
import type { BillingSettings, PriceHealth } from "@/lib/billing/catalog";
import { lowMarginItems, moveRefusedItems, type OfferView } from "@/lib/admin/plans-page";
import { OfferDialog } from "./offer-dialog";
import { OffersSection } from "./offers-section";

// Admin › Plans and prices, cards with health (D592): Needs a look for offers under the minimum and
// agencies that can't move to a new price (D593), then plans and top-up packs.
export function PlansView({ views, health, settings }: { views: OfferView[]; health: Record<string, PriceHealth>; settings: BillingSettings | null }) {
  const byId = useMemo(() => new Map(views.map((v) => [v.product.id, v])), [views]);
  const plans = views.filter((v) => v.plan);
  const packs = views.filter((v) => !v.plan);

  return (
    <div>
      <NeedsALookCard
        items={[...lowMarginItems(views, settings), ...moveRefusedItems(views)]}
        renderAction={(item) => {
          if (!item.key.startsWith("low-")) {
            return (
              <Button variant="outline" size="sm" nativeButton={false} render={<Link href={item.href} prefetch={false} />}>
                {item.action}
              </Button>
            );
          }
          const v = byId.get(item.key.replace(/^low-/, ""));
          if (!v) return null;
          return (
            <OfferDialog
              kind={v.product.kind}
              product={v.product}
              price={v.price}
              agencies={v.agencies - v.ending}
              settings={settings}
              trigger={
                <Button variant="outline" size="sm">
                  <Pencil aria-hidden strokeWidth={1.5} />
                  {item.action}
                </Button>
              }
            />
          );
        }}
      />
      <OffersSection kind="plan" views={plans} health={health} settings={settings} />
      <OffersSection kind="topup" views={packs} health={health} settings={settings} />
    </div>
  );
}
