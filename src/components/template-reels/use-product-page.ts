"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { StatusLine } from "@/lib/journey/thread/schema";
import { PAGE_FAILED } from "@/lib/products/constants";
import { readAgain, startsOver } from "@/lib/products/page/choose";
import { LINK_PROBLEM, cleanProductLink } from "@/lib/products/page/link";
import type { PagePicture } from "@/lib/products/page/types";
import { isPageLive, pageLines } from "@/lib/products/page/view";
import { addressWith, pendingStartFor, readingStarting, type PendingStart } from "@/lib/products/read/view";
import type { ProductPage } from "@/lib/products/schema";
import { useProductPageStatus, useStartProductPage } from "@/hooks/queries/products";
import { isDraftLost } from "@/hooks/queries/template-drafts";

/** The product page link on Add a product: the link typed, Get pictures, and the page read it
 *  starts. The read's id lives in the address as `?page=`, beside the reading's `?job=`, so the
 *  pictures are found again when the page is opened again; a saved product's own page is used when
 *  the address names none. */
export function useProductPage({ clientId, productId, saved, readingLive, onStarted, onArrived }: {
  clientId: string;
  /** The saved product this screen is of; null while a product is being added. */
  productId: string | null;
  /** The page the form holds: a saved product's, or the one that last arrived. */
  saved: ProductPage | null;
  /** Fill in details is starting or running: the page is not read again under it. */
  readingLive: boolean;
  /** Get pictures started a read here. `again` when it is the link the product already holds;
   *  `fresh` when it is another link on a product still being added (the screen starts over). */
  onStarted: (again: boolean, fresh: boolean) => void;
  /** A read's pictures are here, once per read. `mine` when this page started it. */
  onArrived: (page: ProductPage, offered: PagePicture[], mine: boolean) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const inAddress = params.get("page");
  const job = params.get("job");
  const pageId = inAddress ?? saved?.jobId ?? null;
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pendingStart, setPendingStart] = useState<PendingStart | null>(null); // started here, not in the address yet
  const address = useRef({ page: inAddress, job }); // the address now, for the start's answer
  const startedHere = useRef(new Set<string>());
  const handled = useRef<string | null>(null);
  const callbacks = useRef({ onStarted, onArrived });
  useEffect(() => {
    address.current = { page: inAddress, job };
    callbacks.current = { onStarted, onArrived };
  });

  const start = useStartProductPage(clientId);
  const status = useProductPageStatus(clientId, pageId);
  const data = status.data;

  useEffect(() => {
    if (!pageId || data?.status !== "succeeded" || handled.current === pageId) return;
    handled.current = pageId;
    callbacks.current.onArrived({ url: data.url, jobId: pageId }, data.pictures ?? [], startedHere.current.has(pageId));
  }, [pageId, data]);

  const lost = Boolean(pageId) && isDraftLost(status.error); // the read can no longer be found
  // Starting until the address moves on: until then it still names the old read.
  const pending = pendingStartFor(pendingStart, inAddress);
  if (pending !== pendingStart) setPendingStart(pending); // the address moved on: forget it (set during render, as React advises)
  const starting = readingStarting(start.isPending, pending);
  const failed = !starting && (start.isError || lost || data?.status === "failed");
  const live = starting || (Boolean(pageId) && !failed && isPageLive(data));
  let lines: StatusLine[] = [];
  if (!starting && start.isError) lines = [{ text: start.error.message, state: "failed" }];
  else if (lost) lines = [{ text: PAGE_FAILED, state: "failed" }];
  else if (starting || pageId) lines = pageLines(starting ? undefined : data, starting);

  const readUrl = pageId ? data?.url ?? saved?.url ?? null : null; // the link the read on screen is of
  const link = typed ?? readUrl ?? "";
  const cleaned = cleanProductLink(link);
  const canGet = Boolean(link.trim()) && !live && !readingLive;

  function get() {
    if (!canGet) return;
    if (!cleaned) return setProblem(LINK_PROBLEM);
    const again = readAgain(saved, cleaned);
    const fresh = startsOver(productId === null, saved?.url ?? readUrl, cleaned);
    // The read on the screen is replaced by this one: the Reels list stops showing it.
    start.mutate({ url: cleaned, replaces: pageId, productId }, {
      onSuccess: ({ jobId: next }) => {
        startedHere.current.add(next);
        setPendingStart({ job: next, from: address.current.page });
        callbacks.current.onStarted(again, fresh);
        // Another link: the old reading was of the other page, so the address lets go of it too.
        router.replace(addressWith(pathname, { job: fresh ? null : address.current.job, page: next }), { scroll: false });
      },
    });
  }

  return {
    link,
    setLink: (value: string) => { setTyped(value); setProblem(null); },
    problem, get, canGet, lines, live,
    /** The pictures the read on screen offered; none while another read is starting. */
    offered: !starting && pageId && data?.status === "succeeded" ? data.pictures ?? [] : [],
    /** A link is typed that Get pictures has not read: Fill in details would not use it. */
    needsGet: Boolean(link.trim()) && !live && !failed && cleaned !== readUrl,
  };
}
