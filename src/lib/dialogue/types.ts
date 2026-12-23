// D687 — what a Multishot plan stores about its lines. Kept apart from multishot-plan.ts so the
// renderer (render.ts) and the plan module can both use them without importing each other.

/** One line as the writer placed it in a shot, after code checked and fixed it. */
export type PlacedLine = {
  /** The line's id for the write that placed it ("L1"); `MultishotPlan.lines` says what it meant. */
  lineId: string;
  /** A person's handle, "camera" or "nobody". */
  to: string;
  /** Seen saying it in this shot; false = heard over the picture. */
  onScreen: boolean;
  delivery: string;
  gesture: string;
  listeners: Array<{ who: string; does: string }>;
  /** The next cut's id when the line goes on into it (worked out by code), else null. */
  runsInto?: string | null;
};

/** What a line id meant when the plan was written: speaker and words, as code filled them in. */
export type StoredLine = {
  id: string;
  castId: string | null;
  speaker: string;
  narrator: boolean;
  text: string;
  delivery: string;
  language: string;
  /** The speaker as the line named them when the plan was written; absent on plans before it. */
  saidBy?: string;
  /** Its words or speaker were changed on the prompt node: this prompt's own, so a different line
   *  on the Multishot node does not make the plan out of date. */
  edited?: boolean;
};

/** A person of the clip when the plan was written: handle, picture, look and voice. */
export type StoredPerson = {
  castId: string;
  handle: string;
  name: string;
  /** The Avatar node id: cited as `@[Name](refId)`, numbered per model when the prompt is built. */
  refId: string;
  look: string;
  voice: string;
};
