"use client";

import { useState } from "react";
import { useAllReels } from "@/hooks/queries/reels";
import type { ReelRow } from "@/lib/reels/schema";
import { ReelsList } from "./reels-list";
import type { Whose } from "./use-reels-view";

/** Reels across the brands a person is on, on the home page: their own first. */
export function HomeReels({ initial }: { initial: ReelRow[] }) {
  const [whose, setWhose] = useState<Whose>("mine");
  const rows = useAllReels({ initialData: initial }).data ?? initial;
  return <ReelsList rows={rows} showBrand whose={whose} onWhose={setWhose} />;
}
