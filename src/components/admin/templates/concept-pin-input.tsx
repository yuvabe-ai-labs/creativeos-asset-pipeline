"use client";

import { useState } from "react";
import { Link } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { submitPinLink } from "@/lib/templates/pull/view";

/** A box for a Pinterest pin link. It says so when the text is not a pin link; only a pin link is sent. */
export function ConceptPinInput({ busy, onLink }: { busy: boolean; onLink: (url: string) => void }) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const send = () => setProblem(submitPinLink(text, onLink));
  return (
    <div className="flex w-full flex-col gap-1.5">
      <InputGroup>
        <InputGroupAddon>
          <Link strokeWidth={1.5} aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          value={text}
          disabled={busy}
          placeholder="Paste a Pinterest pin link"
          aria-label="Pinterest pin link"
          aria-invalid={problem !== null}
          aria-describedby={problem ? "pin-link-problem" : undefined}
          onChange={(e) => { setText(e.target.value); setProblem(null); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); send(); } }}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton disabled={busy} onClick={send}>Get the video</InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {problem && <p id="pin-link-problem" role="alert" className="text-sm text-destructive">{problem}</p>}
    </div>
  );
}
