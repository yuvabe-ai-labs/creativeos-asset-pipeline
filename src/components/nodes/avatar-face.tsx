"use client";

import { UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Avatar } from "@/lib/avatars/schema";

const FACE_SIZE = { sm: "size-5", chip: "size-7", md: "size-10" } as const;

/** An avatar's face in a circle, or a person glyph before it has one. */
export function AvatarFace({ avatar, size }: { avatar: Avatar; size: "sm" | "chip" | "md" }) {
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted", FACE_SIZE[size])}>
      {avatar.front ? (
        // eslint-disable-next-line @next/next/no-img-element -- a storage URL, sized by CSS
        <img src={avatar.front.url} alt="" className="size-full object-cover object-top" />
      ) : (
        <UserRound className="size-3/5 text-muted-foreground/50" strokeWidth={1.5} />
      )}
    </span>
  );
}
