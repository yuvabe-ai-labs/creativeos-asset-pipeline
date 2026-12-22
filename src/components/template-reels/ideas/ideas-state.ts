import { canTick } from "@/lib/reels/rules";
import type { IdeaPick, ReelIdea } from "@/lib/reels/schema";

// What step 2 holds while a person picks a concept, writes ideas and ticks some. Pure: the hook
// (use-ideas) only wires it to the requests. Nothing here is saved; leaving the page loses it.

/** An idea on the page, with the writing that produced it: the server reads a ticked idea back by these two ids. */
export type WrittenIdea = { idea: ReelIdea; jobId: string };
export type IdeasState = {
  conceptId: string | null;
  stories: string;
  written: WrittenIdea[];
  /** In the order ticked: the order the reels are made in. */
  tickedIds: string[];
  /** The writing being waited for, or the last one that landed. */
  jobId: string | null;
  landedJob: string | null;
};

export const emptyIdeas: IdeasState = { conceptId: null, stories: "", written: [], tickedIds: [], jobId: null, landedJob: null };

/** Another concept starts the step afresh: its ideas, ticks and stories belonged to the old one. */
export function pickConcept(state: IdeasState, conceptId: string): IdeasState {
  return state.conceptId === conceptId ? state : { ...emptyIdeas, conceptId };
}

export function setStories(state: IdeasState, stories: string): IdeasState {
  return { ...state, stories };
}

const tickedWritten = (state: IdeasState): WrittenIdea[] =>
  state.tickedIds.flatMap((id) => state.written.filter((w) => w.idea.id === id));

export function tickedOf(state: IdeasState): ReelIdea[] {
  return tickedWritten(state).map((w) => w.idea);
}

/** Ticks or unticks. A fourth idea, and one that breaks a rule, can't be ticked. */
export function toggle(state: IdeasState, idea: ReelIdea): IdeasState {
  if (state.tickedIds.includes(idea.id)) return { ...state, tickedIds: state.tickedIds.filter((id) => id !== idea.id) };
  return canTick(tickedOf(state), idea) ? { ...state, tickedIds: [...state.tickedIds, idea.id] } : state;
}

/** The ticked ideas as the server is told of them. */
export function picksOf(state: IdeasState): IdeaPick[] {
  return tickedWritten(state).map((w) => ({ jobId: w.jobId, ideaId: w.idea.id }));
}

/** What Write ideas must not write again: the ticked ideas. */
export const keepOf = picksOf;

export function started(state: IdeasState, jobId: string): IdeasState {
  return { ...state, jobId };
}

/** A finished writing's ideas reach the page, once: the ticked ideas stay, first; the rest are replaced. */
export function landed(state: IdeasState, jobId: string, ideas: ReelIdea[]): IdeasState {
  if (state.jobId !== jobId || state.landedJob === jobId) return state;
  return { ...state, landedJob: jobId, written: [...tickedWritten(state), ...ideas.map((idea) => ({ idea, jobId }))] };
}
