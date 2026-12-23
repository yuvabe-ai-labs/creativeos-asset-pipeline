"use client";

import { useMemo } from "react";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import { useClientId } from "@/components/canvas/client-id-context";
import { useCanvasId } from "@/components/canvas/canvas-id-context";
import { useAvatarsById } from "@/hooks/queries/avatars";
import { useScriptPeople } from "@/hooks/queries/script-people";
import { scriptAvatarNodes } from "@/lib/avatars/canvas";
import { seededShots, type PresenterRowInput } from "@/lib/avatars/presenter";
import { resolveShotPeople, type ShotPerson } from "@/lib/avatars/people";
import { shotsForNode } from "@/lib/scripts/script-people-map";
import type { ShotOnScreen } from "@/lib/avatars/in-shot";
import type { Avatar } from "@/lib/avatars/schema";

export type ShotPersonView = ShotPerson & { avatar: Avatar };
/** `loading`: the script's people or an avatar is still being read, so `people` may be short (D692). */
export type ShotPeopleView = { people: ShotPersonView[]; shots: ShotOnScreen[]; loading?: boolean };

const EMPTY: ShotPeopleView = { people: [], shots: [] };

// D687 — the people of a prompt node's shot, read from the canvas and the canvas-wide script people
// query, through the same pure rules the request uses (`resolveShotPeople`), so the People list and
// the faces show what generation sends. Makes no request of its own beyond each avatar's cached detail.
export function useShotPeople(promptNodeId: string | null | undefined): ShotPeopleView {
  const nodes = useCanvasStore((s) => s.nodes);
  const edges = useCanvasStore((s) => s.edges);
  const clientId = useClientId();
  const maps = useScriptPeople(useCanvasId());

  const found = useMemo(() => {
    if (!promptNodeId) return null;
    const node = nodes.find((n) => n.id === promptNodeId);
    if (!node) return null;
    const sources = new Set(edges.filter((e) => e.target === promptNodeId).map((e) => e.source));
    const rows: PresenterRowInput[] = nodes
      .filter((n) => sources.has(n.id))
      .map((n) => ({ nodeId: n.id, type: n.type ?? "", data: n.data as Record<string, unknown> }));
    const seeded = seededShots(rows);
    if (!seeded) return null;
    const avatarNodes = scriptAvatarNodes(seeded.scriptNodeId, nodes, edges);
    if (avatarNodes.length === 0) return null;
    return { seeded, avatarNodes, data: node.data as Record<string, unknown> };
  }, [promptNodeId, nodes, edges]);

  // Keyed by value: `found` is rebuilt on every canvas change (a drag), the ids rarely are.
  const idsKey = found?.avatarNodes.map((a) => a.avatarId).join("\n") ?? "";
  const ids = useMemo(() => (idsKey ? idsKey.split("\n") : []), [idsKey]);
  const avatars = useAvatarsById(clientId, ids);

  return useMemo(() => {
    if (!found) return EMPTY;
    const map = maps?.[found.seeded.scriptNodeId] ?? null;
    const shots = shotsForNode(map, found.seeded);
    const ready = new Map(found.avatarNodes.flatMap((a) => {
      const avatar = avatars.get(a.avatarId);
      return avatar ? [[a.avatarNodeId, avatar] as const] : [];
    }));
    const people = resolveShotPeople({
      avatars: found.avatarNodes.flatMap((a) => {
        const avatar = ready.get(a.avatarNodeId);
        return avatar ? [{ avatarNodeId: a.avatarNodeId, avatarId: a.avatarId, name: avatar.name }] : [];
      }),
      people: map,
      shots,
      promptData: found.data,
    }).flatMap((p) => {
      const avatar = ready.get(p.avatarNodeId);
      return avatar ? [{ ...p, avatar }] : [];
    });
    const loading = maps === undefined || ready.size < found.avatarNodes.length;
    return { people, shots, loading };
  }, [found, maps, avatars]);
}
