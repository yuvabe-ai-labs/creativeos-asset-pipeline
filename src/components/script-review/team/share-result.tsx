// src/components/script-review/team/share-result.tsx
"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { ShareLinkField } from "./share-link-field";

export type ShareResult = { number: number; path: string };

/** "Version N is shared" with the link. The result is kept while it closes, so the words do not change
 *  as it fades. */
export function ShareResultDialog({ result, open, onClose }: { result: ShareResult | null; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open && result !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{result ? `Version ${result.number} is shared` : "Shared"}</DialogTitle>
          <DialogDescription>
            The link stays the same for every version. Send it however you usually reach the client.
          </DialogDescription>
        </DialogHeader>
        {result && <ShareLinkField path={result.path} />}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Done</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const ShowShareResult = createContext<((result: ShareResult) => void) | null>(null);

/** Holds the share result above whatever shared it. Moving into In review changes the stage, and the
 *  button that moved (the copilot's send card) is gone after it; the result stays on screen here. */
export function ShareResultProvider({ children }: { children: ReactNode }) {
  const [result, setResult] = useState<ShareResult | null>(null);
  const [open, setOpen] = useState(false);
  const show = useCallback((next: ShareResult) => { setResult(next); setOpen(true); }, []);
  return (
    <ShowShareResult.Provider value={show}>
      {children}
      <ShareResultDialog result={result} open={open} onClose={() => setOpen(false)} />
    </ShowShareResult.Provider>
  );
}

/** Shows a share result from the nearest provider; null when there is none. */
export function useShowShareResult() {
  return useContext(ShowShareResult);
}
