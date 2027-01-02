"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitLink } from "@/lib/templates/pull/view";

/** A box for a Pinterest pin link or an Instagram reel link (D741). It says so when the text is
 *  neither; only such a link is sent. */
export function ConceptLinkInput({ busy, onLink }: { busy: boolean; onLink: (url: string) => void }) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const send = () => setProblem(submitLink(text, onLink));
  return (
    <div className="flex w-full flex-col gap-1.5">
      <Label htmlFor="video-link" className="text-[0.9375rem] font-semibold">Or paste a link to a Pinterest pin or an Instagram reel</Label>
      <div className="flex flex-wrap gap-2.5">
        <Input
          id="video-link"
          value={text}
          disabled={busy}
          placeholder="https://pinterest.com/pin/… or https://instagram.com/reel/…"
          className="min-w-[280px] flex-1"
          aria-invalid={problem !== null}
          aria-describedby={problem ? "video-link-problem" : "video-link-hint"}
          onChange={(e) => { setText(e.target.value); setProblem(null); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); send(); } }}
        />
        <Button type="button" variant="outline" disabled={busy} onClick={send}>Get the video</Button>
      </div>
      {problem
        ? <p id="video-link-problem" role="alert" className="text-sm text-destructive">{problem}</p>
        : <p id="video-link-hint" className="text-[0.8125rem] text-muted-foreground">The app fetches the video and reads it the same way. The video becomes the concept&apos;s cover clip.</p>}
    </div>
  );
}
