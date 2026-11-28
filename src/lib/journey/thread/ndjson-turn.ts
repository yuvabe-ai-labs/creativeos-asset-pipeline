import "server-only";
import { after, NextResponse } from "next/server";
import { NDJSON_HEADERS } from "./turn-events";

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
