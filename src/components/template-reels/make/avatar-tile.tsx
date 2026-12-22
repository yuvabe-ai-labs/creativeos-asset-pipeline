"use client";

import { useRef } from "react";
import { Loader2 } from "lucide-react";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { GatedButton } from "@/components/permissions/gated-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAvatarCredits } from "@/hooks/queries/reels";
import { PRODUCT_PICTURE_EXTENSIONS } from "@/lib/products/constants";
import type { ClipAvatar } from "@/lib/reels/schema";
import { COST_PENDING } from "./use-make-it";

const ACCEPT = PRODUCT_PICTURE_EXTENSIONS.map((e) => `.${e}`).join(",");

/** The avatar of a reel's clip (board 3a), where a shot's sketch sits: once set, its picture; until
 *  then a dashed tile with Create avatar (Seedance) or Upload (the other two). */
export function AvatarTile({ avatar, takesPhoto, mayGenerate, creating, uploading, onCreate, onUpload }: {
  avatar: ClipAvatar | null;
  /** The model takes a photo of a person: Upload, not Create avatar. */
  takesPhoto: boolean;
  mayGenerate: boolean;
  creating: boolean;
  uploading: boolean;
  onCreate: () => void;
  onUpload: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const cost = useAvatarCredits();

  if (avatar) {
    return (
      <div className="relative aspect-[3/4] w-[150px] self-start overflow-hidden rounded-lg border bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={avatar.url} alt="The avatar" className="size-full object-cover" />
      </div>
    );
  }

  return (
    <div className="flex aspect-[3/4] w-[150px] flex-col justify-between self-start rounded-lg border border-dashed border-primary/40 bg-primary/[0.03] p-2.5">
      <span className="text-eyebrow-sm">Avatar</span>
      {takesPhoto ? (
        <>
          <Button variant="outline" disabled={uploading} onClick={() => input.current?.click()}>{uploading && <Loader2 className="animate-spin" strokeWidth={1.5} aria-hidden />}Upload</Button>
          <Input
            ref={input} type="file" accept={ACCEPT} className="hidden" aria-hidden tabIndex={-1}
            onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onUpload(file); }}
          />
        </>
      ) : (
        <span className="flex flex-col gap-1.5">
          <GatedButton allowed={mayGenerate} variant="outline" disabled={creating || cost === null} disabledReason={cost === null ? COST_PENDING : null} triggerClassName="block" className="w-full" onClick={onCreate}>
            {creating && <Loader2 className="animate-spin" strokeWidth={1.5} aria-hidden />}Create avatar
          </GatedButton>
          <span className="inline-flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <AvatarCreditCost credits={cost} />
            {cost !== null && "credits"}
          </span>
        </span>
      )}
    </div>
  );
}
