"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { StatusLine } from "@/lib/journey/thread/schema";
import type { ConceptSource } from "@/lib/templates/schema";
import { DRAFT_FAILED } from "@/lib/templates/constants";
import type { ConceptDraft } from "@/lib/templates/draft/clean";
import { clipProblem, draftLines, isDraftLive } from "@/lib/templates/draft/view";
import { isDraftLost, useConceptDraftStatus, useStartConceptDraft, useUploadConceptClip } from "@/hooks/queries/template-drafts";

/** The video side of the concept page: upload, start a reading, follow it, hand over its draft.
 *  The reading's job id lives in the address (`?job=`), so opening the page again mid-reading, or
 *  after it finished, lands on the same reading. `onDraft` is called once per reading, with the
 *  video it was read from, where that came from and whether this page started it. */
export function useConceptDraft({ categoryId, onDraft }: {
  categoryId: string;
  onDraft: (draft: ConceptDraft, from: { clipUrl: string | null; source: ConceptSource | null; startedHere: boolean }) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const jobId = useSearchParams().get("job");
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const uploadClip = useUploadConceptClip();
  const start = useStartConceptDraft();
  const status = useConceptDraftStatus(jobId);
  const data = status.data;

  const applied = useRef<string | null>(null);
  const startedHere = useRef(new Set<string>());
  const handOver = useRef(onDraft);
  useEffect(() => { handOver.current = onDraft; });
  useEffect(() => {
    if (jobId && data?.status === "succeeded" && data.draft && applied.current !== jobId) {
      applied.current = jobId;
      handOver.current(data.draft, { clipUrl: data.clipUrl ?? null, source: data.source ?? null, startedHere: startedHere.current.has(jobId) });
    }
  }, [jobId, data]);

  /** Sends the video to storage and returns its URL. Throws a sentence when it can't. */
  async function upload(file: File): Promise<string> {
    const refused = clipProblem(file);
    if (refused) throw new Error(refused);
    setProblem(null);
    setUploadPercent(0);
    try {
      return (await uploadClip.mutateAsync({ file, onProgress: setUploadPercent })).clipUrl;
    } finally {
      setUploadPercent(null);
    }
  }

  function draftFrom(clipUrl: string, source: ConceptSource | null) {
    setProblem(null);
    start.mutate({ categoryId, clipUrl, source }, {
      onSuccess: ({ jobId: next }) => {
        startedHere.current.add(next);
        router.replace(`${pathname}?job=${next}`, { scroll: false });
      },
      onError: (e) => setProblem(e.message),
    });
  }

  const lost = Boolean(jobId) && isDraftLost(status.error); // the reading can no longer be found
  const failed = problem !== null || lost || data?.status === "failed";
  const reading = !failed && (uploadPercent !== null || start.isPending || (Boolean(jobId) && isDraftLive(data)));
  const draft = data?.status === "succeeded" ? data.draft : null;
  // The newest reading's video: the one asked for while its start waits or after it failed to
  // start, else the followed reading's (all a page opened again knows).
  const asked = start.isPending || problem !== null ? start.variables : undefined;
  const video: { clipUrl: string | null; source: ConceptSource | null } = asked ? { clipUrl: asked.clipUrl, source: asked.source ?? null } : { clipUrl: data?.clipUrl ?? null, source: data?.source ?? null };

  let lines: StatusLine[] = [];
  if (problem !== null) lines = [{ text: problem, state: "failed" }];
  else if (lost) lines = [{ text: DRAFT_FAILED, state: "failed" }];
  else if (uploadPercent !== null || start.isPending || jobId) lines = draftLines(start.isPending ? undefined : data, uploadPercent);

  return {
    upload, draftFrom, lines, reading, failed,
    /** True once this reading has produced a draft. */
    drafted: draft !== null,
    places: draft?.places ?? [],
    measured: draft?.measured ?? null,
    /** How many shots a long video had left out; a draft made before this was counted says none. */
    leftOutShots: draft?.leftOutShots ?? 0,
    /** The video the reading is of: the form's own video is lost when the page is opened again. */
    clipUrl: data?.clipUrl ?? null,
    /** Where that video came from (null for an upload). */
    source: data?.source ?? null,
    /** The video the newest reading is of, from the moment it is asked for: what the page shows
     *  while it runs, and what Try again reads after it failed. */
    video,
    /** True while a reading is starting or running (not while a file is being sent). */
    live: !failed && (start.isPending || (Boolean(jobId) && isDraftLive(data))),
    /** True while a file is being sent to storage. */
    uploading: uploadPercent !== null,
  };
}
