"use client";

import { useState } from "react";
import { useIdeasStatus, useStartIdeas } from "@/hooks/queries/reels";
import { isDraftLost } from "@/hooks/queries/template-drafts";
import type { StatusLine } from "@/lib/journey/thread/schema";
import { IDEAS_FAILED } from "@/lib/reels/constants";
import { ideasLines } from "@/lib/reels/ideas/view";
import { parseStories } from "@/lib/reels/rules";
import type { IdeaPick, ReelIdea } from "@/lib/reels/schema";
import * as ideas from "./ideas-state";

/** Step 2's state and its one request: the concept picked, the stories typed, the ideas written
 *  and the ones ticked. Ideas appear only after Write ideas; writing again keeps the ticked ones. */
export function useIdeas({ clientId, productId }: { clientId: string; productId: string }): {
  conceptId: string | null; pickConcept(id: string): void; stories: string; setStories(v: string): void;
  ideas: ReelIdea[]; ticked: ReelIdea[]; toggle(idea: ReelIdea): void;
  write(): void; writing: boolean; lines: StatusLine[]; error: string | null; picks: IdeaPick[];
} {
  const [state, setState] = useState(ideas.emptyIdeas);
  const start = useStartIdeas(clientId);
  const waitingFor = state.jobId !== null && state.landedJob !== state.jobId ? state.jobId : null;
  const status = useIdeasStatus(clientId, waitingFor);
  const data = waitingFor ? status.data : undefined;

  // A finished writing lands once (set during render, as React advises for state derived from a read).
  if (waitingFor && data?.status === "succeeded") setState(ideas.landed(state, waitingFor, data.ideas));

  const lost = waitingFor !== null && isDraftLost(status.error);
  const failed = !start.isPending && (start.isError || lost || data?.status === "failed");
  const writing = start.isPending || (waitingFor !== null && !failed);
  let lines: StatusLine[] = [];
  if (start.isPending) lines = ideasLines(undefined, true);
  else if (start.isError) lines = [{ text: start.error.message, state: "failed" }];
  else if (lost) lines = [{ text: IDEAS_FAILED, state: "failed" }];
  else if (waitingFor) lines = ideasLines(data, !data);

  function write() {
    const conceptId = state.conceptId;
    if (!conceptId || writing) return;
    start.mutate(
      { productId, conceptId, stories: parseStories(state.stories), keep: ideas.keepOf(state) },
      // The concept may have been changed while the request was out: its answer is then not for this page.
      { onSuccess: ({ jobId }) => setState((s) => (s.conceptId === conceptId ? ideas.started(s, jobId) : s)) },
    );
  }

  return {
    conceptId: state.conceptId,
    pickConcept: (id) => {
      if (id !== state.conceptId) start.reset();
      setState((s) => ideas.pickConcept(s, id));
    },
    stories: state.stories,
    setStories: (v) => setState((s) => ideas.setStories(s, v)),
    ideas: state.written.map((w) => w.idea),
    ticked: ideas.tickedOf(state),
    toggle: (idea) => setState((s) => ideas.toggle(s, idea)),
    write, writing, lines,
    error: failed ? lines.find((l) => l.state === "failed")?.text ?? IDEAS_FAILED : null,
    picks: ideas.picksOf(state),
  };
}
