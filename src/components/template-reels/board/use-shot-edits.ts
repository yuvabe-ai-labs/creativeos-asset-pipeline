"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useAddShot, useFlowReel, useOrderShots, useRemoveShot } from "@/hooks/queries/reels";
import { moveInOrder } from "@/lib/admin/model-page";
import { canEditShots, canRemoveShot } from "@/lib/reels/rules";
import type { Reel, ShotTextKey } from "@/lib/reels/schema";
import { refusalMessage } from "../refusal-message";

/** The four things a person does to a board's shots (add, move, remove, rewrite the lines), with
 *  their messages, and the words the last rewrite changed (marked until the next change). */
export function useShotEdits(reel: Reel, clientId: string, batchId: string) {
  const addShot = useAddShot(clientId, batchId);
  const order = useOrderShots(clientId, batchId);
  const removeShot = useRemoveShot(clientId, batchId);
  const flow = useFlowReel(clientId, batchId);
  const [rewritten, setRewritten] = useState<Record<string, ShotTextKey[]>>({});
  const fail = (e: Error) => toast.error(refusalMessage(e));
  const idle = !addShot.isPending && !order.isPending && !removeShot.isPending && !flow.isPending;

  return {
    /** The shots can be changed: the reel is ready, no clip is made, and nothing of these is saving. */
    can: canEditShots(reel) && idle,
    /** A shot can be removed: as `can`, and also on a board that needs a fix. */
    canRemove: canRemoveShot(reel) && idle,
    adding: addShot.isPending,
    rewriting: flow.isPending,
    rewritten,
    add(at: number, note: string, done: () => void) {
      addShot.mutate({ reelId: reel.id, at, note }, { onSuccess: () => { setRewritten({}); done(); }, onError: fail });
    },
    move(shotId: string, delta: -1 | 1) {
      if (order.isPending) return;
      const next = moveInOrder(reel.shots.map((s) => s.id), shotId, delta);
      if (!next) return;
      order.mutate({ reelId: reel.id, order: next }, { onSuccess: () => setRewritten({}), onError: fail });
    },
    remove(shotId: string) {
      removeShot.mutate({ reelId: reel.id, shotId }, { onSuccess: () => { setRewritten({}); toast.success("Shot removed"); }, onError: fail });
    },
    rewrite() {
      setRewritten({});
      flow.mutate(reel.id, {
        onSuccess: ({ changed }) => {
          if (Object.values(changed).every((keys) => keys.length === 0)) return void toast.success("The lines already fit.");
          setRewritten(changed);
        },
        onError: fail,
      });
    },
  };
}

export type ShotEdits = ReturnType<typeof useShotEdits>;
