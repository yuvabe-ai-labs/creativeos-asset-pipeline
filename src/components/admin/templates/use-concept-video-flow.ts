"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { toast } from "sonner";
import type { ConceptForm, ConceptSource, TemplateConcept } from "@/lib/templates/schema";
import type { useClipPull } from "./use-clip-pull";
import type { useConceptDraft } from "./use-concept-draft";

type Video = { clipUrl: string; source: ConceptSource | null };

/** Adding a concept's video: a file or a pin link is got and measured, the admin checks what the
 *  app got, and only then is it read. Holds no form of its own: the editor passes the form, and
 *  the video the page is showing now (`current`). `edited` is whether the form holds changes that
 *  reading would replace (its video and source do not count: a pulled video sets both first). */
export function useConceptVideoFlow({ saved, form, patch, edited, current, draft, pull, startedFromRef }: {
  saved: TemplateConcept | null;
  form: ConceptForm;
  patch: (next: Partial<ConceptForm>) => void;
  edited: boolean;
  current: { clipUrl: string | null; source: ConceptSource | null };
  draft: ReturnType<typeof useConceptDraft>;
  pull: ReturnType<typeof useClipPull>;
  startedFromRef: RefObject<ConceptForm | null>;
}) {
  const [asking, setAsking] = useState<Video | null>(null); // the video a new draft would be read from
  const applied = useRef<string | null>(null);

  // A video that arrives is the form's video, so it plays on the left while it is checked.
  useEffect(() => {
    const got = pull.pulled;
    if (got && pull.jobId && applied.current !== pull.jobId) {
      applied.current = pull.jobId;
      patch({ clipUrl: got.clipUrl, source: got.source });
    }
  }, [pull.pulled, pull.jobId, patch]);

  /** Reads the video: it is now the form's, the pull is over, and the page follows the reading. */
  function startDraft({ clipUrl, source }: Video) {
    startedFromRef.current = form;
    draft.draftFrom(clipUrl, source);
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
    readPulled: () => { if (pull.pulled) readOrAsk({ clipUrl: pull.pulled.clipUrl, source: pull.pulled.source }); },
    /** Back to the video the concept had: nothing for a new concept. */
    chooseAnother: () => { patch({ clipUrl: saved?.clipUrl ?? null, source: saved?.source ?? null }); pull.clear(); },
    draftAgain: () => { if (current.clipUrl) readOrAsk({ clipUrl: current.clipUrl, source: current.source }); },
    keepForm: () => setAsking(null),
    confirmAsk: () => { const video = asking; setAsking(null); if (video) startDraft(video); },
  };
}
