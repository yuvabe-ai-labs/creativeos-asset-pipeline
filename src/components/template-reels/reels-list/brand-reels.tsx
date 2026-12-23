"use client";

import { useState } from "react";
import { useReels } from "@/hooks/queries/reels";
import type { ReelRow } from "@/lib/reels/schema";
import { FromTemplateButton } from "../from-template-button";
import { ReelsList } from "./reels-list";
import type { Whose } from "./use-reels-view";

/** A brand's reels, on its Scripts page: everyone's first. One read for the list, followed while
 *  a reel on it is being written or drawn. */
export function BrandReels({ clientId, clientSlug, initial }: { clientId: string; clientSlug: string; initial: ReelRow[] }) {
  const [whose, setWhose] = useState<Whose>("everyone");
  const rows = useReels(clientId, { initialData: initial }).data ?? initial;
  return <ReelsList rows={rows} showBrand={false} whose={whose} onWhose={setWhose} emptyAction={<FromTemplateButton clientSlug={clientSlug} />} />;
}
