"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useUploadClientLogo } from "@/hooks/queries/clients";
import { useFinishAction, useRefreshBatch, useSaveEndWords, useSaveFinishSettings } from "@/hooks/queries/reels";
import { logoProblem } from "@/lib/clients/logo";
import { hasEndWords, sameEndWords } from "@/lib/reels/rules";
import type { EndWords, Reel } from "@/lib/reels/schema";
import { cleanEndWords } from "../../../../public/reel-finish/end.mjs";
import { refusalMessage } from "../refusal-message";

// A reel's end card on its board (D742): its words as they are typed, and the presses of a brand
// with no logo. The components hold no rules.

/** How long after the last key the words are saved. */
export const WORDS_SAVE_MS = 600;
const EMPTY: EndWords = { line: "", button: "", where: "" };

export type EndCardPress = "add" | "skip" | "replace";
export type EndCardState = {
  /** The words in the fields, as typed. */
  words: EndWords;
  /** The same words as they are kept (trimmed); null when the reel has none and none were typed. */
  clean: EndWords | null;
  /** The reel has words kept, a line or a button. */
  kept: boolean;
  type: (key: keyof EndWords, value: string) => void;
  /** Words typed are still to be saved, or being saved: Finish again waits for them. */
  held: boolean;
  wordsError: string | null;
  /** The press being carried out, and why the last one stopped. */
  running: EndCardPress | null;
  error: string | null;
  /** A logo was added here, in this visit. */
  added: boolean;
  /** Saves what is still to be saved. False when it could not be: nothing should then be made. */
  settle: () => Promise<boolean>;
  skip: () => Promise<void>;
  addLogo: (file: File) => Promise<void>;
  replaceName: (file: File) => Promise<void>;
};

export function useEndCard(reel: Reel, clientId: string, batchId: string): EndCardState {
  const { mutateAsync: saveWords, isPending: saving, isError: unsaved, error: wordsError } = useSaveEndWords(clientId, batchId, reel.id);
  const saveSettings = useSaveFinishSettings(clientId, batchId, reel.id);
  const finish = useFinishAction(clientId, batchId);
  const upload = useUploadClientLogo(clientId);
  const refresh = useRefreshBatch(clientId, batchId);

  // What was typed stays in the fields after it is saved, so a space typed last is not taken away
  // under the person's hands. It goes when the reel gets other words (a finish that wrote them).
  const [typed, setTyped] = useState<EndWords | null>(null);
  const [scheduled, setScheduled] = useState(false);
  const held = scheduled || saving;
  const kept = reel.endWords;
  const clean = typed ? cleanEndWords(typed) : kept;
  const [seen, setSeen] = useState(kept);
  if (!sameEndWords(seen, kept)) {
    setSeen(kept);
    if (typed && !held && !unsaved && !sameEndWords(clean, kept)) setTyped(null);
  }
  const words = typed ?? kept ?? EMPTY;

  // The words still to be saved (with no timer once a save of them has failed), and the save in flight.
  const due = useRef<{ words: EndWords; timer?: ReturnType<typeof setTimeout> } | null>(null);
  const last = useRef<Promise<boolean> | null>(null);
  const send = useCallback((): Promise<boolean> => {
    const next = due.current;
    if (!next) return last.current ?? Promise.resolve(true);
    clearTimeout(next.timer);
    due.current = null;
    setScheduled(false);
    const save: Promise<boolean> = saveWords({ reelId: reel.id, words: next.words }).then(
      () => true,
      () => {
        // Still to be saved, unless other words were typed or sent since.
        if (last.current === save && !due.current) due.current = { words: next.words };
        return false;
      },
    ).finally(() => {
      // Over: its result is not the answer for a later press, when nothing may be left to save.
      if (last.current === save) last.current = null;
    });
    last.current = save;
    return save;
  }, [saveWords, reel.id]);
  // Leaving the page within the wait still saves what was typed.
  useEffect(() => () => void send(), [send]);

  const type = (key: keyof EndWords, value: string) => {
    const next = { ...words, [key]: value };
    setTyped(next);
    clearTimeout(due.current?.timer);
    due.current = null;
    const toSave = cleanEndWords(next);
    // Typed back to what is kept: nothing to write (rule 4).
    const write = toSave !== null && !sameEndWords(toSave, kept ?? EMPTY);
    if (write) due.current = { words: toSave, timer: setTimeout(() => void send(), WORDS_SAVE_MS) };
    setScheduled(write);
  };

  const [running, setRunning] = useState<EndCardPress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  /** One press, start to end. The words typed are saved first: the finish it starts reads them. */
  const run = async (press: EndCardPress, steps: () => Promise<void>) => {
    setRunning(press);
    setError(null);
    try {
      if (await send()) await steps();
    } catch (e) {
      setError(refusalMessage(e instanceof Error ? e : new Error(String(e))));
    }
    setRunning(null);
  };
  const finishAgain = async (useName: boolean) => {
    await saveSettings.mutateAsync({ reelId: reel.id, settings: { ...reel.finishSettings, useName } });
    await finish.mutateAsync({ reelId: reel.id, action: "again" });
  };
  /** Uploads the logo, then does the rest; the board is read again either way, since the brand has a logo now. */
  const withLogo = async (press: EndCardPress, file: File, rest?: () => Promise<void>) => {
    const problem = logoProblem(file.name);
    if (problem) return setError(problem);
    await run(press, async () => {
      await upload.mutateAsync(file);
      setAdded(true);
      try {
        await rest?.();
      } finally {
        await refresh();
      }
    });
  };

  return {
    words, clean, kept: hasEndWords(kept), type, held,
    // Not once they are typed back to what is kept: nothing is then unsaved.
    wordsError: wordsError instanceof Error && !sameEndWords(clean ?? EMPTY, kept ?? EMPTY) ? wordsError.message : null,
    running, error, added, settle: send,
    skip: () => run("skip", () => finishAgain(true)),
    // The server finishes every reel of the brand that waits for a logo, this one among them.
    addLogo: (file) => withLogo("add", file),
    replaceName: (file) => withLogo("replace", file, () => finishAgain(false)),
  };
}
