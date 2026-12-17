"use client";

import { ThreadStatusLines } from "@/components/journey/thread-status-lines";
import { EditableField } from "@/components/nodes/editable-field";
import { Button } from "@/components/ui/button";
import { detailsForFields } from "@/lib/products/answers";
import { mayStartReading } from "@/lib/products/read/view";
import { ProductDetailRows } from "./product-detail-rows";
import { ProductReelRows } from "./product-reel-rows";
import type { useAddProductForm } from "./use-add-product-form";

/** The right of Add a product: what Fill in details is doing, then the details to check. Before a
 *  reading it says what Fill in details does; a product of a kind not yet supported gets no form. */
export function ProductDetailsPanel({ api, clientName }: { api: ReturnType<typeof useAddProductForm>; clientName: string }) {
  const { form, category, lines, live, failed, unsupported } = api;
  const uploading = api.uploads.some((u) => !u.problem);
  const cannotRead = !mayStartReading({ starting: api.starting, live, pictures: form.pictures.length, uploading });
  const hasForm = Boolean(form.categoryId);
  const cannotSave = api.saving || live || uploading || !form.name.trim() || !form.productType || form.pictures.length === 0
    || (!api.isNew && !api.changed);
  const { fixed, variable } = detailsForFields(form.details, category?.fields ?? []);

  return (
    <section className="flex min-w-0 flex-col gap-5 rounded-xl border bg-card p-5 shadow-card">
      {!hasForm && (
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-semibold">Product details</h2>
          {lines.length === 0 && !unsupported && <span className="text-sm text-muted-foreground">Not filled in yet</span>}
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

      {!hasForm && lines.length === 0 && !unsupported && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Fill in details looks at your pictures and the brand KB, sets the category and fills in what it can. You check everything before the product is added.
          </p>
          <p className="text-sm text-muted-foreground">Add the box and back label if you have them: that is where the ingredients and claims are.</p>
          <Button className="w-fit" disabled={cannotRead} onClick={api.fill}>Fill in details</Button>
        </div>
      )}

      {hasForm && (
        <>
          <div className="flex flex-col gap-1">
            <h2 className="font-display text-xl font-medium">
              <EditableField value={form.name} placeholder="Name the product" ariaLabel="Product name" onCommit={api.setName} />
            </h2>
            <p className="px-1.5 text-sm text-muted-foreground">{form.categoryName} › {form.productType || "Pick the product type"}</p>
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Details</h3>
            <ProductDetailRows
              productTypes={category?.productTypes ?? []}
              productType={form.productType}
              rows={fixed}
              onProductType={api.setProductType}
              onChange={api.setFixed}
            />
          </div>
          {variable.length > 0 && (
            <div className="flex flex-col gap-3">
              <h3 className="text-sm font-semibold">For the reels · add as many as fit</h3>
              <ProductReelRows rows={variable} onAdd={api.addValue} onRemove={api.removeValue} />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <Button variant="outline" disabled={cannotRead} onClick={api.fill}>Fill in details again</Button>
            <div className="flex flex-col items-end gap-1">
              <Button disabled={cannotSave} onClick={api.submit}>
                {api.isNew ? (api.saving ? "Adding…" : "Add product") : api.saving ? "Saving…" : "Save changes"}
              </Button>
              {api.isNew && <p className="text-xs text-muted-foreground">Adds it to {clientName}&apos;s products, so every reel of it can use it.</p>}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
