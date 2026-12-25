"use client";

import { useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { GatedButton } from "@/components/permissions/gated-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAvatarCredits } from "@/hooks/queries/reels";
import { AVATAR_DESCRIPTION_MAX } from "@/lib/avatars/constants";
import { PRODUCT_PICTURE_EXTENSIONS } from "@/lib/products/constants";
import type { ClipAvatar } from "@/lib/reels/schema";
import { COST_PENDING } from "./use-make-it";

const ACCEPT = PRODUCT_PICTURE_EXTENSIONS.map((e) => `.${e}`).join(",");

/** The avatar of a reel's clip, laid out as a shot's sketch is: the
 *  picture, then (on Seedance) a box with the description it is made from and the button that
 *  creates it, with its cost. Until an avatar is set the picture is a dashed tile, which holds
 *  Upload on the models that take a photo. The parent keys this by `description`, so the box
 *  starts again from the words of the avatar now on the tile. */
export function AvatarTile({ avatar, takesPhoto, mayGenerate, canCreate, again, description, creating, uploading, onCreate, onUpload }: {
  avatar: ClipAvatar | null;
  /** The model takes a photo of a person: Upload, not Create avatar. */
  takesPhoto: boolean;
  mayGenerate: boolean;
  /** Create avatar is offered: Seedance, with no avatar yet or one this reel made. */
  canCreate: boolean;
  /** The avatar on the tile is one this reel made: the button creates it again. */
  again: boolean;
  /** What the box starts with: the description the avatar was made from, else the reel's own. */
  description: string;
  creating: boolean;
  uploading: boolean;
  onCreate: (description: string) => void;
  onUpload: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const cost = useAvatarCredits();
  const [text, setText] = useState(description);

  return (
    <div className="flex w-[190px] flex-none flex-col gap-2 self-start">
      {avatar ? (
        <div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg border bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={avatar.url} alt="The avatar" className="size-full object-cover" />
          {creating && <Skeleton className="absolute inset-0 rounded-none opacity-80" />}
        </div>
      ) : creating ? (
        <Skeleton className="aspect-[3/4] w-full rounded-lg" />
      ) : (
        <div className="flex aspect-[3/4] w-full flex-col justify-between rounded-lg border border-dashed border-primary/40 bg-primary/[0.03] p-2.5">
          <span className="text-xs font-semibold text-muted-foreground">No avatar yet</span>
          {takesPhoto && (
            <>
              <Button variant="outline" disabled={uploading} onClick={() => input.current?.click()}>{uploading && <Loader2 className="animate-spin" strokeWidth={1.5} aria-hidden />}Upload</Button>
              <Input
                ref={input} type="file" accept={ACCEPT} className="hidden" aria-hidden tabIndex={-1}
                onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onUpload(file); }}
              />
            </>
          )}
        </div>
      )}
      {canCreate && mayGenerate && (
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={AVATAR_DESCRIPTION_MAX}
          rows={6}
          disabled={creating}
          aria-label="Describe the avatar (optional)"
          placeholder="Describe the avatar (optional)"
          className="max-h-56 min-h-0 px-2 py-1.5 text-xs leading-relaxed md:text-xs"
        />
      )}
      {canCreate && (
        <GatedButton
          allowed={mayGenerate} variant="outline" size="xs" disabled={creating || cost === null} disabledReason={cost === null ? COST_PENDING : null}
          // The label and its cost wrap onto a second line before they are cut.
          triggerClassName="block" className="h-auto min-h-7 w-full flex-wrap whitespace-normal py-1" onClick={() => onCreate(text)}
        >
          {creating ? "Creating…" : again ? "Create again" : "Create avatar"}
          {cost !== null && <span aria-hidden>·</span>}
          <AvatarCreditCost credits={cost} />
          {cost !== null && "credits"}
        </GatedButton>
      )}
    </div>
  );
}
