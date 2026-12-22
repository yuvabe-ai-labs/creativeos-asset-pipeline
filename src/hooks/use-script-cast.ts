"use client";

import { useMemo } from "react";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import { useClientId } from "@/components/canvas/client-id-context";
import { useCanvasId } from "@/components/canvas/canvas-id-context";
import { useAvatarsById } from "@/hooks/queries/avatars";
import { useScriptPeople } from "@/hooks/queries/script-people";
import { scriptAvatarNodes } from "@/lib/avatars/canvas";
import { resolveShotPeople } from "@/lib/avatars/people";
import { savedScriptIdOf, type ScriptCastEntry } from "@/lib/scripts/script-people-map";
import type { ShotPersonView } from "@/hooks/use-shot-people";

export type ScriptCast = {
  people: ShotPersonView[];
  /** The saved script's cast, or empty when the script has none (or did not come from one). */
  cast: ScriptCastEntry[];
  /** Cast members no connected avatar stands for. */
  missing: ScriptCastEntry[];
  savedScriptId: string | null;
};

// D686 — every avatar connected to a Script node, joined to its cast by the same rules prompt nodes
// use (`resolveShotPeople`, with no shots: the Script node only needs who is whom). No request of
// its own beyond each avatar's cached detail.
export function useScriptCast(scriptId: string): ScriptCast {
  const clientId = useClientId();
  const nodes = useCanvasStore((s) => s.nodes);
  const edges = useCanvasStore((s) => s.edges);
  const map = useScriptPeople(useCanvasId())?.[scriptId] ?? null;

  const avatarNodes = useMemo(() => scriptAvatarNodes(scriptId, nodes, edges), [scriptId, nodes, edges]);
  const savedScriptId = useMemo(() => {
    const data = nodes.find((n) => n.id === scriptId)?.data as Record<string, unknown> | undefined;
    return data ? savedScriptIdOf(data) : null;
  }, [scriptId, nodes]);
  const idsKey = avatarNodes.map((a) => a.avatarId).join("\n");
  const ids = useMemo(() => (idsKey ? idsKey.split("\n") : []), [idsKey]);
  const avatars = useAvatarsById(clientId, ids);

  return useMemo(() => {
    const cast = map?.cast ?? [];
    const people = resolveShotPeople({
      avatars: avatarNodes.flatMap((a) => {
        const avatar = avatars.get(a.avatarId);
        return avatar ? [{ avatarNodeId: a.avatarNodeId, avatarId: a.avatarId, name: avatar.name }] : [];
      }),
      people: map,
      shots: [],
      promptData: {},
    }).flatMap((p) => {
      const avatar = avatars.get(p.avatarId);
      return avatar ? [{ ...p, avatar }] : [];
    });
    const missing = cast.filter((c) => !people.some((p) => p.castId === c.id));
    return { people, cast, missing, savedScriptId };
  }, [avatarNodes, avatars, map, savedScriptId]);
}
