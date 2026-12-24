"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitPinLink } from "@/lib/templates/pull/view";

/** A box for a Pinterest pin link. It says so when the text is not a pin link; only a pin link is sent. */
export function ConceptPinInput({ busy, onLink }: { busy: boolean; onLink: (url: string) => void }) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const send = () => setProblem(submitPinLink(text, onLink));
  return (
    <div className="flex w-full flex-col gap-1.5">
      <Label htmlFor="pin-link" className="text-[0.9375rem] font-semibold">Or paste a link to a Pinterest pin</Label>
      <div className="flex flex-wrap gap-2.5">
        <Input
          id="pin-link"
          value={text}
          disabled={busy}
          placeholder="https://pinterest.com/pin/…"
          className="min-w-[280px] flex-1"
          aria-invalid={problem !== null}
          aria-describedby={problem ? "pin-link-problem" : "pin-link-hint"}
          onChange={(e) => { setText(e.target.value); setProblem(null); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); send(); } }}
        />
        <Button type="button" variant="outline" disabled={busy} onClick={send}>Get the video</Button>
      </div>
      {problem
        ? <p id="pin-link-problem" role="alert" className="text-sm text-destructive">{problem}</p>
        : <p id="pin-link-hint" className="text-[0.8125rem] text-muted-foreground">The app fetches the pin&apos;s video and reads it the same way. The video becomes the concept&apos;s cover clip.</p>}
    </div>
  );
}
