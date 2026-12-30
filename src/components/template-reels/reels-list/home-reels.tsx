"use client";

import { useAllProductsInProgress } from "@/hooks/queries/products";
import { useAllReels } from "@/hooks/queries/reels";
import type { ReelRow } from "@/lib/reels/schema";
import { ReelsList } from "./reels-list";

/** Reels across the brands a person is on, on the home page, with the products still being added. */
export function HomeReels({ initial }: { initial: ReelRow[] }) {
  const rows = useAllReels({ initialData: initial }).data ?? initial;
  const products = useAllProductsInProgress().data;
  return <ReelsList rows={rows} products={products} showBrand />;
}
