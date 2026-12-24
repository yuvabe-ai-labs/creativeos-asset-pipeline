"use client";

import { useShallow } from "zustand/react/shallow";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import { useClientId } from "@/components/canvas/client-id-context";
import { useCanvasId } from "@/components/canvas/canvas-id-context";
import { useCachedAvatars } from "@/hooks/queries/avatars";
import { useScriptPeople } from "@/hooks/queries/script-people";
import { nameForMatch } from "@/lib/avatars/in-shot";
import type { ReelScript } from "@/lib/nodes/reel-script";

/**
 * D472 — the people on this canvas, by their avatars' names, for "who says this line". Reads the
 * avatars the canvas's Avatar nodes already loaded (no fetch). It scans the canvas's nodes, so it
 * belongs only in a view that is open one at a time (a focus view), never in a node's card.
 *
 * D476 — and the people who speak in the script this Multishot came from, so a character with no
 * avatar yet can still be picked.
 *
 * Each person once: the script's name for them ("Ramya") wins over their avatar's ("Ramya (Rust
 * Pink)"), so a line's speaker stays one of the choices. When everyone in the script's cast has an
 * avatar, an avatar linked to nobody in it (an older one left on the canvas) is not offered.
 */
export function useCanvasPeople(multishotNodeId?: string): string[] {
  const clientId = useClientId();
  const ids = useCanvasStore(
    useShallow((s) => [...new Set(s.nodes.flatMap((n) => (n.type === "avatar" && n.data.avatarId ? [n.data.avatarId] : [])))]),
  );
  const scriptNodeId = useCanvasStore((s) => {
    const multishot = multishotNodeId ? s.nodes.find((n) => n.id === multishotNodeId) : undefined;
    return (multishot?.data as { seededFrom?: { scriptNodeId?: string } } | undefined)?.seededFrom?.scriptNodeId ?? null;
  });
  const scriptSpeakers = useCanvasStore(
    useShallow((s) => {
      const script = scriptNodeId ? s.nodes.find((n) => n.id === scriptNodeId) : undefined;
      const parsed = (script?.data as { parsed?: ReelScript } | undefined)?.parsed;
      return speakersOf(parsed);
    }),
  );
  const cast = useScriptPeople(useCanvasId())?.[scriptNodeId ?? ""]?.cast ?? [];
  const avatars = useCachedAvatars(clientId, ids);
  const castFull = cast.length > 0 && cast.every((c) => c.avatarId && ids.includes(c.avatarId));
  const offered = castFull ? ids.filter((id) => cast.some((c) => c.avatarId === id)) : ids;
  const avatarNames = offered.flatMap((id) => {
    const name = avatars.get(id)?.name?.trim();
    return name ? [name] : [];
  });
  return uniquePeople([...scriptSpeakers, ...avatarNames]);
}

/** Each person once, by their name without bracketed notes; the first spelling is kept. */
export function uniquePeople(names: string[]): string[] {
  const seen = new Set<string>();
  return names.filter((n) => {
    const key = nameForMatch(n);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** D476 — everyone the script gives a line to on camera, in the order they first speak. */
export function speakersOf(script: ReelScript | undefined): string[] {
  const names = (script?.visual_script?.shots ?? []).flatMap((shot) =>
    (shot.voiceover ?? []).map((l) => l.speaker?.trim() ?? "").filter((s) => s && s !== "narrator"),
  );
  return [...new Set(names)];
}
