"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PictureSlotGrid, type PictureSlot } from "@/components/scripts/picture-slot-grid";
import { PRODUCT_PICTURE_EXTENSIONS, PRODUCT_PICTURES_MAX } from "@/lib/products/constants";
import type { ProductPicture } from "@/lib/products/schema";
import { ChooseProductDialog } from "./choose-product-dialog";
import { ownPictures } from "@/lib/products/page/choose";
import { PagePicturesGrid } from "./page-pictures-grid";
import { ProductLinkField } from "./product-link-field";
import type { useProductPage } from "./use-product-page";
import type { PictureUpload } from "./use-picture-uploads";
import { cn } from "@/lib/utils";

const ACCEPT = PRODUCT_PICTURE_EXTENSIONS.map((e) => `.${e}`).join(",");

/** The left of Add a product: choose a product already added, or bring in this one's pictures,
 *  from its page (ticked there) or uploaded. Each picture still uploading shows its own percent; one that failed, its own Try again. */
export function ProductPicturesPanel({ clientId, clientSlug, hasProducts, dirty, pictures, page, uploads, onToggle, onAddFiles, onRemove, onRetry, onDismiss }: {
  clientId: string;
  clientSlug: string;
  hasProducts: boolean;
  /** Unsaved answers on the page: choosing another product asks first. */
  dirty: boolean;
  pictures: ProductPicture[];
  /** The product page link and what its read offered. */
  page: ReturnType<typeof useProductPage>;
  uploads: PictureUpload[];
  /** Ticks or unticks one of the page's pictures. */
  onToggle: (url: string) => void;
  onAddFiles: (files: File[]) => void;
  onRemove: (url: string) => void;
  onRetry: (id: string) => void;
  onDismiss: (id: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const slots: PictureSlot[] = [
    ...ownPictures(pictures, page.offered).map((p, i) => ({ url: p.url, name: `Picture ${i + 1}`, onRemove: () => onRemove(p.url) })),
    ...uploads.map((u) => ({
      url: u.preview,
      name: u.name,
      percent: u.problem ? undefined : u.percent,
      problem: u.problem ?? undefined,
      onRetry: u.problem ? () => onRetry(u.id) : undefined,
      onRemove: () => onDismiss(u.id),
    })),
  ];
  const room = pictures.length + uploads.length < PRODUCT_PICTURES_MAX; // every picture counts, the page's too
  const fromPage = page.offered.length > 0;
  const count = slots.length === 1 ? "1 picture" : `${slots.length} pictures`;

  return (
    <section
      className="flex flex-col gap-3.5 rounded-xl border bg-card p-5 shadow-card"
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onAddFiles(Array.from(e.dataTransfer.files ?? [])); }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Product pictures</h2>
        {hasProducts && <ChooseProductDialog clientId={clientId} clientSlug={clientSlug} dirty={dirty} />}
      </div>
      <ProductLinkField page={page} />
      <PagePicturesGrid offered={page.offered} pictures={pictures} onToggle={onToggle} />
      {slots.length > 0 && (
        <>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[0.8125rem] text-foreground/80">{fromPage ? `Your pictures · ${slots.length}` : count}</span>
            <span className="text-xs text-muted-foreground">Remove any you don&apos;t want</span>
          </div>
          {/* Square tiles, no add slot: the button below adds. */}
          <PictureSlotGrid
            pictures={slots}
            slots={slots.length}
            over={over}
            onAdd={() => inputRef.current?.click()}
            plain
          />
        </>
      )}
      {room && (
        <Button
          variant="ghost"
          onClick={() => inputRef.current?.click()}
          className={cn(
            "h-auto w-full rounded-[10px] border-[1.5px] border-dashed border-primary/40 py-3 text-[0.9375rem] font-semibold text-primary hover:bg-primary/5 hover:text-primary",
            over && "border-primary bg-primary/5",
          )}
        >
          <Plus strokeWidth={1.5} />
          Add pictures
        </Button>
      )}
      <Input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple
        className="hidden"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => { onAddFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }}
      />
      <p className="text-[0.8125rem] text-muted-foreground">Always the client&apos;s real product. Products are never generated.</p>
    </section>
  );
}
