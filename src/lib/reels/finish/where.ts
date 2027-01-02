import { answerAsLine } from "@/lib/products/answers";
import type { ProductDetails } from "@/lib/products/schema";
import { END_LIMITS } from "../../../../public/reel-finish/end.mjs";

// Where to buy, on a reel's end card (D740). Looked up by code from what the product already says,
// never written by a model. Pure.

/** The product's "where to buy" detail when it has one of at most END_LIMITS.where characters; else
 *  the site's name from its page link (the host without "www.") when that fits too; else "". A name too
 *  long for the card is left off: handed on, it would have cleanEndWords refuse the line and button. */
export function whereToBuy(details: ProductDetails | null, pageUrl: string | null): string {
  const detail = details ? answerAsLine(details, "where_to_buy").value.trim() : "";
  if (detail && detail.length <= END_LIMITS.where) return detail;
  try {
    // URL already gives the host in lower case.
    const site = new URL(pageUrl ?? "").hostname.replace(/^www\./, "");
    return site.length <= END_LIMITS.where ? site : "";
  } catch {
    return "";
  }
}
