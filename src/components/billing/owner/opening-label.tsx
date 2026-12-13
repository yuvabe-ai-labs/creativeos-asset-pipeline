import { Loader2 } from "lucide-react";

/** The clicked buy button while its payment gets ready: a spinner and what is happening. */
export function OpeningLabel() {
  return (
    <>
      <Loader2 aria-hidden strokeWidth={1.5} className="animate-spin" />
      Opening payment…
    </>
  );
}
