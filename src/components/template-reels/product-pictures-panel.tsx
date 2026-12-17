"use client";

import { useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { PictureSlotGrid, type PictureSlot } from "@/components/scripts/picture-slot-grid";
import { PRODUCT_PICTURE_EXTENSIONS, PRODUCT_PICTURES_MAX } from "@/lib/products/constants";
import type { ProductPicture } from "@/lib/products/schema";
import { ChooseProductDialog } from "./choose-product-dialog";
import { ProductLinkPlaceholder } from "./product-link-placeholder";
import type { PictureUpload } from "./use-picture-uploads";

const ACCEPT = PRODUCT_PICTURE_EXTENSIONS.map((e) => `.${e}`).join(",");

/** The left of Add a product: choose a product already added, or bring in this one's pictures.
 *  Each picture still uploading shows its own percent; one that failed, its own Try again. */
export function ProductPicturesPanel({ clientId, clientSlug, hasProducts, dirty, pictures, uploads, onAddFiles, onRemove, onRetry, onDismiss }: {
  clientId: string;
  clientSlug: string;
  hasProducts: boolean;
  /** Unsaved answers on the page: choosing another product asks first. */
  dirty: boolean;
  pictures: ProductPicture[];
  uploads: PictureUpload[];
  onAddFiles: (files: File[]) => void;
  onRemove: (url: string) => void;
  onRetry: (id: string) => void;
  onDismiss: (id: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const slots: PictureSlot[] = [
    ...pictures.map((p, i) => ({ url: p.url, name: `Picture ${i + 1}`, onRemove: () => onRemove(p.url) })),
    ...uploads.map((u) => ({
      url: u.preview,
      name: u.name,
      percent: u.problem ? undefined : u.percent,
      problem: u.problem ?? undefined,
      onRetry: u.problem ? () => onRetry(u.id) : undefined,
      onRemove: () => onDismiss(u.id),
    })),
  ];
  const room = slots.length < PRODUCT_PICTURES_MAX;

  return (
    <section
      className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-card"
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onAddFiles(Array.from(e.dataTransfer.files ?? [])); }}
    >
      <h2 className="font-semibold">Product pictures</h2>
      {hasProducts && <ChooseProductDialog clientId={clientId} clientSlug={clientSlug} dirty={dirty} />}
      <ProductLinkPlaceholder />
      <PictureSlotGrid
        pictures={slots}
        slots={slots.length + (room ? 1 : 0)}
        over={over}
        onAdd={() => inputRef.current?.click()}
        className="auto-rows-[6.5rem]"
      />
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
      <p className="text-xs text-muted-foreground">Always the client&apos;s real product. Products are never generated.</p>
    </section>
  );
}
