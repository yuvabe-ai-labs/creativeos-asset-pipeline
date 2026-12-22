"use client";

import Link from "next/link";
import { Clock, Sparkles } from "lucide-react";
import { ThreadStatusLines } from "@/components/journey/thread-status-lines";
import { EditableField } from "@/components/nodes/editable-field";
import { Button } from "@/components/ui/button";
import { detailsForFields, neededForIdeas } from "@/lib/products/answers";
import { needsAnswer } from "@/lib/products/constants";
import { cleanProductLink } from "@/lib/products/page/link";
import { mayStartReading } from "@/lib/products/read/view";
import { cn } from "@/lib/utils";
import { ProductClaims } from "./product-claims";
import { ProductDetailRows } from "./product-detail-rows";
import { ProductReelRows } from "./product-reel-rows";
import type { useAddProductForm } from "./use-add-product-form";

/** The boards' small section label: 12px, semibold, lightly tracked. */
const LABEL = "text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground";
const PILL = "rounded-full px-3 py-1 text-[0.8125rem] font-semibold";
const GHOST_WIDTHS = ["w-[62%]", "w-[40%]", "w-[55%]", "w-[48%]", "w-[70%]"];

/** A page address's site, for showing: "www.shop.example". */
function siteOf(link: string): string | null {
  const url = cleanProductLink(link);
  return url ? new URL(url).hostname : null;
}

/** The right of Add a product: what Fill in details is doing, then the details to check. Before a
 *  reading it says what Fill in details does; a product of a kind not yet supported gets no form. */
export function ProductDetailsPanel({ api, clientName }: { api: ReturnType<typeof useAddProductForm>; clientName: string }) {
  const { form, category, lines, live, failed, unsupported } = api;
  const uploading = api.uploads.some((u) => !u.problem);
  const cannotRead = !mayStartReading({ starting: api.starting, live, pictures: form.pictures.length, uploading, pageLive: api.page.live });
  const hasForm = Boolean(form.categoryId);
  // Ideas are built from these, so the product is not added without them (no trip back from step 2).
  const needed = neededForIdeas(form.details, category?.fields ?? []).map((f) => f.name);
  const neededLine = needed.length > 0 ? needsAnswer(new Intl.ListFormat("en", { type: "conjunction" }).format(needed)) : null;
  const cannotSave = api.saving || live || uploading || !form.name.trim() || !form.productType || form.pictures.length === 0 || needed.length > 0
    || (!api.isNew && !api.changed);
  const { fixed, variable } = detailsForFields(form.details, category?.fields ?? []);

  const count = form.pictures.length;
  const pictureCount = count === 1 ? "1 picture" : `${count} pictures`;
  const sources = [
    form.page ? { name: siteOf(form.page.url) ?? "The product page", note: "Read" } : { name: "No product page", note: "Not added" },
    { name: count === 0 ? "No pictures yet" : pictureCount, note: count === 0 ? "Add some first" : form.page ? "Chosen" : "Uploaded" },
  ];
  /** Said by Fill in details while a link is typed that Get pictures has not read. */
  const needsGet = api.page.needsGet && <p className="text-[0.8125rem] font-medium text-warning-text">Press Get pictures to use this page.</p>;
  const waiting = !hasForm && lines.length === 0 && !unsupported;

  return (
    <section className="flex min-w-0 flex-col gap-[1.125rem] rounded-xl border bg-card p-[1.375rem] shadow-card">
      {!hasForm && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-display text-xl font-semibold">Product details</h2>
            {waiting && <span className="text-[0.8125rem] text-muted-foreground">Not filled in yet</span>}
          </div>
          <span className={PILL + " bg-muted text-muted-foreground"}>Category: not set yet</span>
        </div>
      )}

      {lines.length > 0 && (
        <div className="flex flex-col gap-3">
          <ThreadStatusLines lines={lines} live={live} />
          {live && <p className="text-sm text-muted-foreground">You can leave this page; the details will be here when you come back.</p>}
          {failed && (
            <Button type="button" variant="outline" size="sm" className="w-fit" disabled={cannotRead} onClick={api.fill}>Try again</Button>
          )}
        </div>
      )}
      {unsupported && <p className="text-sm font-medium text-warning-text">{unsupported}</p>}

      {waiting && (
        <>
          <p className="max-w-xl text-foreground/80">
            Fill in details looks at what&apos;s below, sets the category and fills in what it can. You see each step as it happens, and you check everything before the product is added.
          </p>
          <div className="flex flex-col gap-1">
            <h3 className={LABEL}>Fills in from</h3>
            <ul className="flex flex-col divide-y">
              {sources.map((s) => (
                <li key={s.name} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-2.5 py-2">
                  <Clock className="size-[1.125rem] text-muted-foreground" strokeWidth={1.5} aria-hidden />
                  <span className="text-sm">{s.name}</span>
                  <span className="text-xs text-muted-foreground">{s.note}</span>
                </li>
              ))}
            </ul>
          </div>
          {/* Where the details will be: quiet bars, not content. */}
          <div aria-hidden className="flex flex-col gap-2">
            {GHOST_WIDTHS.map((w) => (
              <div key={w} className="grid grid-cols-[10.5rem_minmax(0,1fr)] items-center gap-3 py-1.5">
                <span className="h-2.5 w-28 rounded-full bg-muted" />
                <span className={cn("h-2.5 rounded-full bg-muted/60", w)} />
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="max-w-md text-[0.8125rem] text-muted-foreground">
              Add more pictures first if you have them: the box and back label hold the ingredients and claims.
            </p>
            <div className="flex flex-col items-end gap-1.5">
              <Button disabled={cannotRead} onClick={api.fill}>
                <Sparkles strokeWidth={1.5} />
                Fill in details
              </Button>
              {needsGet}
            </div>
          </div>
        </>
      )}

      {hasForm && (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2 className="font-display text-xl font-semibold">
                <EditableField value={form.name} placeholder="Name the product" ariaLabel="Product name" onCommit={api.setName} />
              </h2>
              {api.isNew && <p className="px-1.5 text-[0.8125rem] text-muted-foreground">Filled in from {form.page ? `the product page and ${pictureCount}` : pictureCount}</p>}
            </div>
            <span className={PILL + " bg-primary/10 text-primary"}>{form.categoryName} › {form.productType || "Pick the product type"}</span>
          </div>
          <div className="flex flex-col gap-1">
            <h3 className={LABEL}>Details</h3>
            <ProductDetailRows
              productTypes={category?.productTypes ?? []}
              productType={form.productType}
              rows={fixed}
              onProductType={api.setProductType}
              onChange={api.setFixed}
            />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className={LABEL}>For the reels · at least one of each</h3>
            {variable.length > 0 && <ProductReelRows rows={variable} needed={needed} onAdd={api.addValue} onRemove={api.removeValue} />}
            <ProductClaims answer={form.details.maySay} onAdd={api.addClaim} onRemove={api.removeClaim} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="max-w-md text-[0.8125rem] text-muted-foreground">
              {api.isNew ? <>Adds it to {clientName}&apos;s products, so every reel of it can use it.</> : null}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {needsGet}
              {neededLine && <p className="text-[0.8125rem] font-medium text-warning-text">{neededLine}</p>}
              <Button variant="outline" disabled={cannotRead} onClick={api.fill}>Fill in details again</Button>
              <Button variant={api.isNew ? "default" : "outline"} disabled={cannotSave} onClick={api.submit}>
                {api.isNew ? (api.saving ? "Adding…" : "Add product") : api.saving ? "Saving…" : "Save changes"}
              </Button>
              {api.nextPath && !neededLine && <Button nativeButton={false} render={<Link href={api.nextPath} />}>Next: concept and ideas</Button>}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
