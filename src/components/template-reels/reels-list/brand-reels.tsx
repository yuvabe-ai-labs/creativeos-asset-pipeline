"use client";

import { useProductsInProgress } from "@/hooks/queries/products";
import { useReels } from "@/hooks/queries/reels";
import type { ReelRow } from "@/lib/reels/schema";
import { FromTemplateButton } from "../from-template-button";
import { ReelsList } from "./reels-list";

/** A brand's reels, on its Scripts page, with the products still being added. One read for each
 *  list, followed while a reel is being written or drawn, or a product is being read. */
export function BrandReels({ clientId, clientSlug, initial }: { clientId: string; clientSlug: string; initial: ReelRow[] }) {
  const rows = useReels(clientId, { initialData: initial }).data ?? initial;
  const products = useProductsInProgress(clientId).data;
  return <ReelsList rows={rows} products={products} showBrand={false} emptyAction={<FromTemplateButton clientSlug={clientSlug} />} />;
}
