"use client";

import { useState } from "react";
import { AvatarCreditCost } from "@/components/avatars/avatar-credit-cost";
import { GatedButton } from "@/components/permissions/gated-button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAvatarCredits } from "@/hooks/queries/reels";
import { AVATAR_DESCRIPTION_MAX } from "@/lib/avatars/constants";
import type { ClipAvatar } from "@/lib/reels/schema";
import { COST_PENDING } from "./use-make-it";

/** The avatar of a reel's clip, the same on every video model: its picture at a sketch's size, and
 *  beside it the description it is made from, with the button that creates it and its cost. Until an
 *  avatar is set the picture is a dashed tile. The parent keys this by `description`, so the box
 *  starts again from the words of the avatar now on the tile. */
export function AvatarTile({ avatar, mayGenerate, again, description, creating, locked = false, onCreate }: {
  avatar: ClipAvatar | null;
  mayGenerate: boolean;
  /** The avatar on the tile is one this reel made: the button makes a new picture on it. */
  again: boolean;
  /** What the box starts with: the description the avatar was made from, else the reel's own. */
  description: string;
  creating: boolean;
  /** A clip is being made with this avatar: it is not created again until that is over. */
  locked?: boolean;
  onCreate: (description: string) => void;
}) {
  const cost = useAvatarCredits();
  const [text, setText] = useState(description);

  return (
    <div className="flex min-w-0 flex-1 basis-[420px] flex-wrap gap-4">
      <div className="w-[150px] flex-none">
        {avatar ? (
          <div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg border bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={avatar.url} alt="The avatar" className="size-full object-cover" />
            {creating && <Skeleton className="absolute inset-0 rounded-none opacity-80" />}
          </div>
        ) : creating ? (
          <Skeleton className="aspect-[3/4] w-full rounded-lg" />
        ) : (
          <div className="flex aspect-[3/4] w-full items-center justify-center rounded-lg border border-dashed border-primary/40 bg-primary/[0.03] p-2.5 text-center text-xs text-muted-foreground">
            No avatar yet
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-1 basis-56 flex-col gap-2">
        <span className="text-xs font-semibold text-muted-foreground">Description</span>
        {mayGenerate && (
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={AVATAR_DESCRIPTION_MAX}
            rows={6}
            disabled={creating || locked}
            aria-label="Describe the avatar (optional)"
            placeholder="Describe the avatar (optional)"
            className="min-h-0 flex-1 px-2.5 py-2 text-xs leading-relaxed md:text-xs"
          />
        )}
        <GatedButton
          allowed={mayGenerate} variant="outline" size="sm" disabled={creating || locked || cost === null} disabledReason={cost === null ? COST_PENDING : null}
          triggerClassName="self-start" onClick={() => onCreate(text)}
        >
          {creating ? "Creating…" : again ? "Create again" : "Create avatar"}
          {cost !== null && <span aria-hidden>·</span>}
          <AvatarCreditCost credits={cost} />
          {cost !== null && "credits"}
        </GatedButton>
      </div>
    </div>
  );
}
