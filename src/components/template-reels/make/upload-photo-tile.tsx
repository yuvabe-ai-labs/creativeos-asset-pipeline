"use client";

import { useRef } from "react";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PRODUCT_PICTURE_EXTENSIONS } from "@/lib/products/constants";

const ACCEPT = PRODUCT_PICTURE_EXTENSIONS.map((e) => `.${e}`).join(",");

/** Upload a photo for the avatar: a dashed tile at the end of a row of pictures, the size of one. */
export function UploadPhotoTile({ uploading, disabled = false, onUpload }: { uploading: boolean; disabled?: boolean; onUpload: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        variant="outline" disabled={uploading || disabled} onClick={() => input.current?.click()}
        className="aspect-[3/4] h-auto w-[84px] flex-col gap-1.5 rounded-lg border-dashed border-primary/40 text-xs hover:bg-primary/5"
      >
        {uploading ? <Loader2 className="animate-spin" strokeWidth={1.5} aria-hidden /> : <Upload strokeWidth={1.5} aria-hidden />}
        Upload
      </Button>
      <Input
        ref={input} type="file" accept={ACCEPT} className="hidden" aria-hidden tabIndex={-1}
        onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onUpload(file); }}
      />
    </>
  );
}
