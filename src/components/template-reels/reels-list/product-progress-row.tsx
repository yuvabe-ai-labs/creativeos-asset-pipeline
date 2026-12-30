import type { ProductInProgress } from "@/lib/products/progress";
import { ListRowShell } from "./list-row-shell";

/** A product that is being added, in the Reels list: its page or its details are being read, or
 *  they are read and it has not been saved. It opens the Add product screen at that read. */
export function ProductProgressRow({ row, showBrand }: { row: ProductInProgress; showBrand: boolean }) {
  return (
    <ListRowShell
      title={row.title}
      facts={[showBrand ? row.clientName : null, "Product being added", row.startedBy ? `Started by ${row.startedBy}` : null]}
      label={row.label}
      failed={row.failed}
      href={row.href}
      action="Open product"
    />
  );
}
