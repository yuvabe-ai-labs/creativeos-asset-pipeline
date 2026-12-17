"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { avatarsService } from "@/services/avatars.service";
import { useImageModels } from "@/hooks/queries/ai-models";
import { mergeCandidates, type PendingCandidate } from "@/lib/avatars/generation";
import { errorMessage } from "@/lib/avatars/utils";
import {
  AVATAR_BATCH_DEFAULT, AVATAR_DEFAULT_FRONT_MODEL_ID, AVATAR_STYLES,
} from "@/lib/avatars/constants";
import type { Avatar, AvatarCandidate, GenerateFrontInput } from "@/lib/avatars/schema";

const DEFAULT_COMPOSER: GenerateFrontInput = {
  description: "", attributes: {}, styleId: AVATAR_STYLES[0].id,
  modelId: AVATAR_DEFAULT_FRONT_MODEL_ID, count: AVATAR_BATCH_DEFAULT,
};

// D288/D291 — generation state for the Avatar Studio: the front candidates, the images still
// generating, what this avatar has cost, and the two actions that change the avatar (pick a
// front, generate the sheet). One request per image, so each placeholder resolves on its own
// and one failure does not sink the batch.
//
// Also owns the Describe composer's draft (spec §4.1, plan 2 review) and the sheet step's
// direction — both live here, not as local state in their panels, so switching to "Upload photo" or
// leaving the Look step (which unmounts the panels) never loses what was typed.
export function useAvatarGeneration({
  clientId, avatarId, initial, ensureAvatar, onAvatar,
}: {
  clientId: string;
  avatarId: string | null;
  /** What the page read on the server for this avatar — shown at once, and not fetched again. */
  initial?: { candidates: AvatarCandidate[]; spentCredits: number } | null;
  ensureAvatar: () => Promise<Avatar>;
  onAvatar: (avatar: Avatar) => void;
}) {
  const [candidates, setCandidates] = useState<AvatarCandidate[]>(() => initial?.candidates ?? []);
  const [pending, setPending] = useState<PendingCandidate[]>([]);
  const [spentCredits, setSpentCredits] = useState(() => initial?.spentCredits ?? 0);
  const [picking, setPicking] = useState<string | null>(null);
  // One sheet makes all four views at once (D395), so it is busy or it is not.
  const [generatingSheet, setGeneratingSheet] = useState(false);
  // D566 — the Studio's defaults while they are live, else the catalog's.
  const images = useImageModels();
  const [composer, setComposerState] = useState<GenerateFrontInput>(
    () => ({ ...DEFAULT_COMPOSER, modelId: images.liveOr(AVATAR_DEFAULT_FRONT_MODEL_ID) }),
  );
  // D650 — the optional direction for the four views; blank keeps the sheet as it always was.
  const [sheetGuidance, setSheetGuidance] = useState("");
  // D651 — a direction changes the front first, then the views are made from the new front.
  // `sheetPhase` says which of the two is running.
  const [sheetPhase, setSheetPhase] = useState<"look" | "views" | null>(null);
  // Seeded from the server, the first avatar is already loaded.
  const loadedFor = useRef<string | null>(initial ? avatarId : null);

  const setComposer = useCallback((patch: Partial<GenerateFrontInput>) => {
    setComposerState((prev) => ({ ...prev, ...patch }));
  }, []);

  // Every total the server reports is a snapshot of a number that only grows, and responses in
  // a batch can arrive out of order — so the larger snapshot is always the more recent truth.
  const applySpent = useCallback((total: number) => {
    setSpentCredits((prev) => Math.max(prev, total));
  }, []);

  // What was generated before this visit. Merged, not assigned: a draft created in this
  // session may already have results on screen when the load returns.
  useEffect(() => {
    if (!avatarId || loadedFor.current === avatarId) return;
    loadedFor.current = avatarId;
    avatarsService
      .listGenerations(clientId, avatarId)
      .then((loaded) => {
        setCandidates((prev) => mergeCandidates(prev, loaded.candidates));
        applySpent(loaded.spentCredits);
      })
      .catch(() => {
        // The grid is a convenience; a failed load leaves it empty rather than blocking work.
      });
  }, [clientId, avatarId, applySpent]);

  // A failed generation batch (or sheet request) may still have charged credits for the images
  // that DID succeed before the error — refetches the real settled total rather than trusting
  // whatever partial bookkeeping the browser could reconstruct.
  const refreshSpentCredits = useCallback(async (id: string) => {
    try {
      const loaded = await avatarsService.listGenerations(clientId, id);
      applySpent(loaded.spentCredits);
    } catch {
      // Best-effort; the toast already told the operator what happened.
    }
  }, [clientId, applySpent]);

  const generate = useCallback(async (input: GenerateFrontInput) => {
    // The placeholders go up on the click itself. The first Generate of a new avatar also has to
    // create its draft, and waiting for that round trip before showing anything left the click
    // looking dead for seconds (D297 review).
    const batchId = crypto.randomUUID();
    const tiles: PendingCandidate[] = Array.from({ length: input.count }, (_, i) => ({
      key: `${batchId}-${i}`, batchId, modelId: input.modelId,
    }));
    setPending((prev) => [...tiles, ...prev]);

    let target: Avatar;
    try {
      target = await ensureAvatar();
    } catch (e) {
      setPending((prev) => prev.filter((p) => p.batchId !== batchId));
      toast.error(errorMessage(e, "Could not start the avatar"));
      return;
    }

    // The same failure (the credit cap, a blocked prompt) usually hits every image in the
    // batch: report each distinct message once.
    const errors = new Set<string>();
    await Promise.all(tiles.map(async (tile) => {
      try {
        const { candidate, spentCredits: total } = await avatarsService.generateFront(clientId, target.id, {
          description: input.description,
          attributes: input.attributes,
          styleId: input.styleId,
          modelId: input.modelId,
          batchId,
        });
        setCandidates((prev) => mergeCandidates(prev, [candidate]));
        // Null: the server made and charged the image but could not read the total back.
        if (total === null) void refreshSpentCredits(target.id);
        else applySpent(total);
      } catch (e) {
        errors.add(errorMessage(e, "Could not generate the image"));
      } finally {
        setPending((prev) => prev.filter((p) => p.key !== tile.key));
      }
    }));
    for (const text of errors) toast.error(text);
    // The server's number is the source of truth: a partial-batch failure may have charged for
    // the images that succeeded, in an order the per-tile responses above cannot be trusted to
    // reflect (concurrent requests can settle out of order).
    if (errors.size > 0) await refreshSpentCredits(target.id);
  }, [clientId, ensureAvatar, refreshSpentCredits, applySpent]);

  const pickFront = useCallback(async (candidate: AvatarCandidate) => {
    // The front cannot change while a sheet is generating (it was made from the front now on
    // screen) or while another pick is already in flight.
    if (!avatarId || picking || generatingSheet) return;
    setPicking(candidate.generationId);
    try {
      onAvatar(await avatarsService.pickFront(clientId, avatarId, candidate.generationId));
    } catch (e) {
      toast.error(errorMessage(e, "Could not set the front image"));
    } finally {
      setPicking(null);
    }
  }, [clientId, avatarId, picking, generatingSheet, onAvatar]);

  // D651 — the look changed as the direction says, then picked. True once the new front is set;
  // false (with the reason said) when it was not, and the views must not be made.
  const changeLook = useCallback(async (id: string, modelId: string, change: string): Promise<boolean> => {
    let made: Awaited<ReturnType<typeof avatarsService.editFront>>;
    try {
      made = await avatarsService.editFront(clientId, id, { modelId, change, batchId: crypto.randomUUID() });
    } catch (e) {
      toast.error(errorMessage(e, "Could not change the look"));
      await refreshSpentCredits(id);
      return false;
    }
    // In the Look step's results whatever happens next.
    setCandidates((prev) => mergeCandidates(prev, [made.candidate]));
    if (made.spentCredits === null) void refreshSpentCredits(id);
    else applySpent(made.spentCredits);
    try {
      onAvatar(await avatarsService.pickFront(clientId, id, made.candidate.generationId));
      return true;
    } catch (e) {
      toast.error(`${errorMessage(e, "Could not set the new look")} The new look is in the Look step's results.`);
      return false;
    }
  }, [clientId, onAvatar, refreshSpentCredits, applySpent]);

  const generateSheet = useCallback(async (modelId: string, guidance?: string, alsoLook = false) => {
    if (!avatarId || generatingSheet) return;
    const change = guidance?.trim() ?? "";
    setGeneratingSheet(true);
    try {
      if (alsoLook && change) {
        setSheetPhase("look");
        if (!(await changeLook(avatarId, modelId, change))) return;
      }
      setSheetPhase("views");
      try {
        const { avatar, spentCredits: total, failed } =
          await avatarsService.generateSheet(clientId, avatarId, modelId, guidance);
        onAvatar(avatar);
        // One sheet: its views fail together, for one reason, so it is said once.
        for (const error of new Set(failed.map((f) => f.error))) toast.error(error);
        if (total === null) void refreshSpentCredits(avatarId);
        else applySpent(total);
      } catch (e) {
        const reason = errorMessage(e, "Could not generate the profile sheet");
        // The look has already changed by now: say so, or the new front would look like the
        // whole run failed.
        toast.error(alsoLook && change ? `The look changed, but the four views failed: ${reason} Generate them again.` : reason);
        // A 409 (the front changed mid-generation) has already charged for what the server made.
        await refreshSpentCredits(avatarId);
      }
    } finally {
      setGeneratingSheet(false);
      setSheetPhase(null);
    }
  }, [clientId, avatarId, generatingSheet, onAvatar, refreshSpentCredits, applySpent, changeLook]);

  return {
    candidates, pending, spentCredits, picking, generatingSheet,
    composer, setComposer, sheetGuidance, setSheetGuidance,
    sheetPhase,
    generate, pickFront, generateSheet, refreshSpentCredits,
  };
}
