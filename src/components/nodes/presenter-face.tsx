"use client";

import { useShotPeople } from "@/hooks/use-shot-people";
import { peopleInShot } from "@/lib/avatars/people";

// D299, D686 — on a prompt card, a small face for each person in this shot, so the canvas shows who
// each shot carries without opening it.
export function PresenterFace({ promptNodeId }: { promptNodeId: string }) {
  const { people } = useShotPeople(promptNodeId);
  const shown = peopleInShot(people).filter((p) => p.avatar.front);
  if (shown.length === 0) return null;
  return (
    <span className="flex shrink-0 -space-x-1">
      {shown.map((p) => {
        const label = `${p.avatar.name || "Unnamed"}, in this shot`;
        return (
          // eslint-disable-next-line @next/next/no-img-element -- a storage URL, sized by CSS
          <img
            key={p.avatarNodeId}
            src={p.avatar.front!.url}
            alt={label}
            title={label}
            className="size-4 shrink-0 rounded-full object-cover ring-1 ring-border"
          />
        );
      })}
    </span>
  );
}
