"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Package } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useProducts } from "@/hooks/queries/products";
import { templatePath } from "@/lib/products/constants";

/** The brand's products, each with a picture, its name and its category. Loads only once opened;
 *  picking one opens it on this screen, after asking when the page has answers not yet saved. */
export function ChooseProductDialog({ clientId, clientSlug, dirty }: { clientId: string; clientSlug: string; dirty: boolean }) {
  const [open, setOpen] = useState(false);
  const [leavingFor, setLeavingFor] = useState<string | null>(null); // the product picked while answers are unsaved
  const router = useRouter();
  const products = useProducts(clientId, { enabled: open });

  return (
    <>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" className="w-full">Choose an existing product</Button>} />
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Choose a product</DialogTitle>
          <DialogDescription>Products already added for this brand. Pick one to check or change its details.</DialogDescription>
        </DialogHeader>
        {products.isError ? (
          <p className="text-sm text-destructive-text">Couldn&apos;t load the products. Close this and try again.</p>
        ) : !products.data ? (
          <div className="flex flex-col gap-2" aria-hidden><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>
        ) : (
          <ul className="flex flex-col gap-1">
            {products.data.map((p) => (
              <li key={p.id}>
                <Button
                  variant="ghost"
                  className="h-auto w-full justify-start gap-3 px-2 py-2 text-left"
                  onClick={() => {
                    setOpen(false);
                    if (dirty) setLeavingFor(p.id);
                    else router.push(templatePath(clientSlug, p.id));
                  }}
                >
                  <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                    {p.pictureUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.pictureUrl} alt="" className="size-full object-cover" />
                    ) : (
                      <Package className="size-5 text-muted-foreground" strokeWidth={1.5} />
                    )}
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{p.name}</span>
                    <span className="truncate text-xs font-normal text-muted-foreground">{p.categoryName} › {p.productType}</span>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
    <AlertDialog open={leavingFor !== null} onOpenChange={(next) => !next && setLeavingFor(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
          <AlertDialogDescription>The details you changed here haven&apos;t been saved.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Stay</AlertDialogCancel>
          <AlertDialogAction onClick={() => leavingFor && router.push(templatePath(clientSlug, leavingFor))}>Leave</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}
