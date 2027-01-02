"use client";

import { useState, type RefObject } from "react";
import { toast } from "sonner";
import { confirmedVideo, retriedVideo, videoOnRead } from "@/lib/templates/pull/view";
import type { ConceptForm, ConceptSource } from "@/lib/templates/schema";
import type { useClipPull } from "./use-clip-pull";
import type { useConceptDraft } from "./use-concept-draft";

type Video = { clipUrl: string; source: ConceptSource | null };

/** Adding a concept's video: a file, a pin link or an Instagram reel link is got and measured, the admin checks what the
 *  app got, and only then is it read. A video enters the form with the draft read from it, or by
 *  the admin's own choice (Fill it in by hand, or Read this video on a concept with no video yet):
 *  a video awaiting its check, a replaced one and one whose reading failed never change a form that
 *  has a video. `held` is the video the form has now; `edited` is whether the form holds changes
 *  that reading would replace (its video and source do not count). */
export function useConceptVideoFlow({ form, patch, edited, held, draft, pull, startedFromRef }: {
  form: ConceptForm;
  patch: (next: Partial<ConceptForm>) => void;
  edited: boolean;
  held: { clipUrl: string | null; source: ConceptSource | null };
  draft: ReturnType<typeof useConceptDraft>;
  pull: ReturnType<typeof useClipPull>;
  startedFromRef: RefObject<ConceptForm | null>;
}) {
  const [asking, setAsking] = useState<Video | null>(null); // the video a new draft would be read from

  /** Reads the video: the pull is over and the page follows the reading. The video becomes the
   *  form's only when the form has none (videoOnRead); otherwise it comes in with its draft. */
  function startDraft(video: Video) {
    const kept = videoOnRead({ form: held, read: video });
    startedFromRef.current = { ...form, ...kept };
    if (kept.clipUrl !== form.clipUrl) patch(kept); // a page opened again holds its video only from the reading
    draft.draftFrom(video.clipUrl, video.source);
    pull.clear();
  }
  const readOrAsk = (video: Video) => (edited ? setAsking(video) : startDraft(video));

  async function addVideo(file: File) {
    try {
      pull.pullUpload(await draft.upload(file));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not upload the video. Try again.");
    }
  }

  return {
    asking,
    addVideo,
    readPulled: () => { if (pull.pulled) readOrAsk(confirmedVideo(pull.pulled) as Video); },
    /** Fill it in by hand under the check: the pulled video becomes the form's, nothing is read. */
    fillByHand: () => { if (pull.pulled) { patch(confirmedVideo(pull.pulled)); pull.clear(); } },
    /** Only forgets the pull: the form shows the video it already held. */
    chooseAnother: () => pull.clear(),
    /** Reads the video the form holds again, never one still awaiting its check. */
    draftAgain: () => { if (held.clipUrl) readOrAsk({ clipUrl: held.clipUrl, source: held.source }); },
    /** Try again after a reading failed: reads that reading's own video, else the form's. */
    tryAgain: () => { const video = retriedVideo({ form: held, reading: draft.video }); if (video.clipUrl) readOrAsk({ clipUrl: video.clipUrl, source: video.source }); },
    keepForm: () => setAsking(null),
    confirmAsk: () => { const video = asking; setAsking(null); if (video) startDraft(video); },
  };
}
