"use client";

import { useSearchParams } from "next/navigation";
import { safeReturnPath, withReturn } from "@/lib/billing/return-path";

/** The page an owner came to billing from (?from=), carried on billing's own links so the done
 *  dialog after paying can take them back there (D600). */
export function useReturnHref(): (href: string) => string {
  const from = safeReturnPath(useSearchParams()?.get("from"));
  return (href: string) => withReturn(href, from);
}
