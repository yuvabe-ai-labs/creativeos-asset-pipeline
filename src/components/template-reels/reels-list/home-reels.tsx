"use client";

import { useAllReels } from "@/hooks/queries/reels";
import type { ReelRow } from "@/lib/reels/schema";
import { ReelsList } from "./reels-list";

/** Reels across the brands a person is on, on the home page. */
export function HomeReels({ initial }: { initial: ReelRow[] }) {
  const rows = useAllReels({ initialData: initial }).data ?? initial;
  return <ReelsList rows={rows} showBrand />;
}
