import { after, NextResponse } from "next/server";
import type { KbSaved } from "@/lib/journey/kb-copilot/turn";
import type { CanvasInstruction } from "@/lib/canvas-copilot/instructions";
import type { ThreadMessage, ThreadState } from "./schema";

// What a brand KB turn sends to the browser while it runs (D514, D515): one JSON object per line,
// the same wire format the script copilot's first draft uses (D337). The last line is always
// `state` or `error`. `state` carries exactly what the turn used to answer with in one piece, so a
// reader that ignored every other line would still end up right.
export type KbTurnEvent =
  /** The copilot has started a step that changes the page: "Saving the website…". */
  | { type: "step"; text: string }
  /** The next piece of the reply, as it is written. */
  | { type: "text"; delta: string }
  /** The words sent so far were not the reply after all: the copilot went on to do something. */
  | { type: "reset" }
  /** A website or handles were just stored, as the form shows them. */
  | { type: "saved"; saved: KbSaved }
  /** Something else on the page was just written (a field of the KB, a build): re-read it. */
  | { type: "page" }
  /** What the copilot is changing on the page, by target (D520): being written, then written, or not
   *  written after all (refused, or the write failed). */
  | { type: "target"; target: string; phase: "writing" | "written" | "unwritten" }
  | { type: "state"; state: ThreadState; changed: boolean; saved: KbSaved }
  | { type: "error"; error: string };

// What a canvas copilot turn sends (D574), in the same format. `instruction` is a change for the
// editor to carry out on the canvas, in order; the thread only reports what the editor confirms.
// The last line is always `state` (the whole thread as stored) or `error`.
export type CanvasTurnEvent =
  | { type: "step"; text: string }
  | { type: "text"; delta: string }
  | { type: "reset" }
  | { type: "instruction"; instruction: CanvasInstruction }
  | { type: "state"; messages: ThreadMessage[] }
  | { type: "error"; message: string };

export const NDJSON_HEADERS = { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-cache" } as const;

/** A copilot turn answered as a stream of event lines (D514). `turn` sends its events with `emit`;
 *  the stream closes when it is over. A line that cannot be sent (the browser has gone) is dropped
 *  and never stops the turn. The turn is seen through even if the browser leaves in the middle of
 *  it (`after`), so a reply is never lost to a closed tab. `afterwards` runs once the answer has
 *  gone (a trace), and `alongside` is other work the platform must also wait for. */
export function ndjsonTurn<E>(
  turn: (emit: (event: E) => void) => Promise<void>,
  opts: { afterwards?: () => Promise<void>; alongside?: readonly (Promise<unknown> | null)[] } = {},
): NextResponse {
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  const emit = (event: E) => {
    try {
      controller?.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
    } catch {
      // Nobody is reading any more.
    }
  };
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  const run = async () => {
    try {
      await turn(emit);
    } finally {
      try {
        controller?.close();
      } catch {
        // Already closed by the browser going away.
      }
    }
  };
  const work = Promise.all([run().then(() => opts.afterwards?.()), ...(opts.alongside ?? [])]);
  after(() => work);
  return new NextResponse(stream, { headers: NDJSON_HEADERS });
}
