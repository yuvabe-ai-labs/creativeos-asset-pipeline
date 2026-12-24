"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { PRODUCT_PICTURES_MAX } from "@/lib/products/constants";
import type { PagePicture } from "@/lib/products/page/types";
import type { ProductPicture } from "@/lib/products/schema";
import { cn } from "@/lib/utils";

/** The pictures a product's page offered (D682), each with a tick: a ticked one is one of the
 *  product's pictures. The tiles are the Add product page's own square ones. */
export function PagePicturesGrid({ offered, pictures, onToggle }: {
  offered: PagePicture[];
  pictures: ProductPicture[];
  onToggle: (url: string) => void;
}) {
  if (offered.length === 0) return null;
  const chosen = offered.filter((o) => pictures.some((p) => p.url === o.url)).length;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[0.8125rem] text-foreground/80">From the page · {chosen} of {offered.length} chosen</span>
        <span className="text-xs text-muted-foreground">{PRODUCT_PICTURES_MAX} at most</span>
      </div>
      <div className="grid grid-cols-3 gap-2 *:aspect-square">
        {offered.map((o, i) => {
          const on = pictures.some((p) => p.url === o.url);
          return (
            <Label key={o.url} className={cn("relative block cursor-pointer overflow-hidden rounded-[10px] border bg-muted transition-colors duration-200", on && "border-primary")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={o.url} alt="" loading="lazy" className={cn("size-full object-cover transition-opacity duration-200", !on && "opacity-60")} />
              <Checkbox checked={on} aria-label={`Use picture ${i + 1}`} onCheckedChange={() => onToggle(o.url)} className="absolute left-1.5 top-1.5 bg-background" />
            </Label>
          );
        })}
      </div>
    </div>
  );
}
