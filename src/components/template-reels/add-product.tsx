"use client";

import type { ClientProduct } from "@/lib/products/schema";
import type { TemplateCategory } from "@/lib/templates/schema";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ProductDetailsPanel } from "./product-details-panel";
import { ProductPicturesPanel } from "./product-pictures-panel";
import { TemplateSteps } from "./template-steps";
import { useAddProductForm } from "./use-add-product-form";

/** Step 1 of a reel from a template (boards 1b, 1c): a product's page link and pictures on the left, its details
 *  on the right. A new product is stored only at Add product; a saved one at Save changes. */
export function AddProduct({ clientId, clientSlug, clientName, categories, product, hasProducts }: {
  clientId: string;
  clientSlug: string;
  clientName: string;
  categories: TemplateCategory[];
  product: ClientProduct | null;
  /** Whether the brand has a product to choose instead. */
  hasProducts: boolean;
}) {
  const api = useAddProductForm({ clientId, clientSlug, clientName, categories, product });

  return (
    <div className="animate-rise flex flex-col gap-6">
      <TemplateSteps current={0} />
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-3xl font-semibold tracking-[-0.01em]">Add a product</h1>
        <p className="max-w-2xl text-muted-foreground">
          Paste the product&apos;s page or upload its pictures. We fill in the details; check them and add what&apos;s missing. Already added? Choose it instead.
        </p>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <ProductPicturesPanel
          clientId={clientId}
          clientSlug={clientSlug}
          hasProducts={hasProducts}
          dirty={api.dirty}
          pictures={api.form.pictures}
          page={api.page}
          onToggle={api.togglePagePicture}
          uploads={api.uploads}
          onAddFiles={api.addFiles}
          onRemove={api.removePicture}
          onRetry={api.retryUpload}
          onDismiss={api.dismissUpload}
        />
        <ProductDetailsPanel api={api} clientName={clientName} />
      </div>

      <AlertDialog open={api.offered} onOpenChange={(open) => !open && api.declineOffer()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>New details are ready. Replace what&apos;s here?</AlertDialogTitle>
            <AlertDialogDescription>Answers you typed in stay as they are.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep what&apos;s here</AlertDialogCancel>
            <Button onClick={api.acceptOffer}>Replace</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
